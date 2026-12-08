import { Chess } from 'chess.js'
import { sharedEngine } from '../../engine/engine'
import { getCachedEval, isCut, putCachedEval, reviewSearchOptions, toPositionEval } from './positionEval'
import { classifyMoves, gameAccuracy, type MoveReview, repetitionDraws, terminalScore, winPercent, type PositionEval } from './classify'
import { bookChecker } from '../openings/openingsData'
import { db, put, type GameRow } from '../../db/db'
import { clearPartial, loadPartial, savePartial } from './partial'
import { hexHistory } from '../hex/HexRules'
import { fenTurn, uciOf } from '../../chess/util'

export interface ParsedGame {
  startFen: string
  fens: string[]
  moves: { san: string; uci: string; from: string; to: string }[]
  headers: Record<string, string>
  /** Hex positions immediately after normal moves, before any cards at that ply. */
  afterMoves?: string[]
  hexAt?: Record<number, string[]>
}

export function parseGame(pgn: string): ParsedGame {
  const c = new Chess()
  c.loadPgn(pgn)
  const hist = c.history({ verbose: true })
  const startFen = hist[0]?.before ?? c.fen()
  return {
    startFen,
    fens: [startFen, ...hist.map((m) => m.after)],
    moves: hist.map((m) => ({ san: m.san, uci: uciOf(m), from: m.from, to: m.to })),
    headers: c.getHeaders() as Record<string, string>,
  }
}

export function parseSavedGame(game: Pick<GameRow, 'pgn' | 'hex'>): ParsedGame {
  const parsed = parseGame(game.pgn)
  if (!game.hex) return parsed
  const { moves, fens } = hexHistory(game.hex)
  const hexAt: Record<number, string[]> = {}
  let ply = 0
  for (const entry of game.hex.timeline) {
    if (entry.kind === 'move') ply++
    else (hexAt[ply] ??= []).push(entry.label)
  }
  return {
    startFen: game.hex.startFen || fens[0], fens, headers: parsed.headers, hexAt,
    moves: moves.map((m) => ({ san: m.san, uci: uciOf(m), from: m.from, to: m.to })),
    afterMoves: moves.map((m) => m.after),
  }
}

export function historyThrough(parsed: ParsedGame, ply: number) {
  let start = ply
  while (start > 0 && (!parsed.afterMoves || parsed.afterMoves[start - 1] === parsed.fens[start])) start--
  return { startFen: parsed.fens[start], moves: parsed.moves.slice(start, ply).map((move) => move.uci) }
}

export { isCut }

const SAVE_EVERY = 8
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 300

/** Runs Stockfish over every position and stores the review on the game row. */
export async function analyzeGame(
  game: GameRow,
  depth: number,
  onProgress: (done: number, total: number) => void,
  signal?: { cancelled: boolean },
): Promise<GameRow['review'] | null> {
  // variant games are written in Fairy-Stockfish notation that chess.js can't read
  if (game.variant) return null
  const parsed = parseSavedGame(game)
  const engine = sharedEngine()
  await engine.newGame()
  const isBook = await bookChecker()
  // resume where an interrupted review of this game stopped
  const positions: PositionEval[] = loadPartial(game.id, depth, game.pgn, parsed.fens)
  const total = parsed.fens.length
  const repeated = repetitionDraws(parsed.fens)
  if (positions.length) onProgress(positions.length, total)
  const stop = () => {
    savePartial(game.id, depth, game.pgn, positions)
    return null
  }
  const evaluate = async (fen: string, history: ReturnType<typeof historyThrough>, term = terminalScore(fen)) => {
    if (term) return { fen, lines: [], score: term }
    const cached = getCachedEval(depth, fen, history)
    if (cached) return cached
    const search = async () => {
      const t0 = Date.now()
      const res = await engine.search(fen, reviewSearchOptions(depth, history))
      return { res, ms: Date.now() - t0 }
    }
    let { res: r, ms } = await search()
    // An earlier stop can cut a search short. Retry before recording the evaluation.
    for (let retry = 0; retry < MAX_RETRIES && !signal?.cancelled && isCut(r, depth, ms); retry++) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
      if (signal?.cancelled) break
      ;({ res: r, ms } = await search())
    }
    const pos = toPositionEval(fen, r)
    if (!signal?.cancelled && !isCut(r, depth, ms)) putCachedEval(depth, pos, history)
    return pos
  }
  for (let i = positions.length; i < total; i++) {
    if (signal?.cancelled) return stop()
    const fen = parsed.fens[i]
    const term = terminalScore(fen) ?? (!game.hex && repeated[i] && i === total - 1 ? { cp: 0 } : null)
    const pos = await evaluate(fen, historyThrough(parsed, i), term)
    if (signal?.cancelled) return stop()
    positions.push(pos)
    if (positions.length % SAVE_EVERY === 0) savePartial(game.id, depth, game.pgn, positions)
    onProgress(i + 1, total)
  }
  const inBook = (fen: string, ply: number) => ply <= 30 && isBook(fen)
  const moves: MoveReview[] = []
  if (parsed.afterMoves) {
    // A card may change the position that the next move starts from. Grade the
    // chess move itself before applying the card, then start a fresh segment.
    let start = 0
    for (let i = 0; i < parsed.moves.length; i++) {
      if (signal?.cancelled) return stop()
      const after = parsed.afterMoves[i]
      const last = i === parsed.moves.length - 1
      if (!last && after === parsed.fens[i + 1]) continue
      const history = historyThrough(parsed, i)
      const afterPos = after === parsed.fens[i + 1] ? positions[i + 1]
        : await evaluate(after, { ...history, moves: [...history.moves, parsed.moves[i].uci] })
      const segment = [...positions.slice(start, i + 1), afterPos]
      moves.push(...classifyMoves(segment, parsed.moves.slice(start, i + 1), inBook,
        { ply: start, book: start === 0 && parsed.startFen === parsed.fens[0] }))
      start = i + 1
    }
  } else {
    moves.push(...classifyMoves(positions, parsed.moves, inBook))
  }
  const curve = positions.map((p) => winPercent(p.score))
  // short PVs are all the lines panel shows, and keep the synced row small
  const lines = positions.map((p) => p.lines)
  if (signal?.cancelled) return stop()
  const average = (color: 'w' | 'b') => {
    const side = moves.filter((move) => move.color === color)
    return side.length ? side.reduce((total, move) => total + move.accuracy, 0) / side.length : 100
  }
  const accuracy = parsed.afterMoves ? { white: average('w'), black: average('b') } : gameAccuracy(curve, fenTurn(parsed.startFen))
  const review = { depth, accuracy, moves, curve, lines }
  await put<GameRow>('games', { ...game, review })
  clearPartial(game.id)
  return review
}

export async function getGame(id: string): Promise<GameRow | undefined> {
  const g = await db.games.get(id)
  return g && !g.deleted ? g : undefined
}
