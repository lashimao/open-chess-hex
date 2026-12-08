import { Chess } from 'chess.js'
import { formatScore } from '../../engine/engine'
import type { GameRow } from '../../db/db'
import type { MoveReview, Quality } from './classify'

/** Standard NAGs for the qualities that have one. */
const NAG: Partial<Record<Quality, string>> = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' }

function moveNote(move: MoveReview, label: (q: Quality) => string) {
  const parts: string[] = []
  if (move.quality !== 'best' && move.quality !== 'excellent' && move.quality !== 'good' && move.quality !== 'forced') {
    parts.push(`${NAG[move.quality] ?? ''} ${label(move.quality)}.`.trim())
    if (move.bestSan && move.bestSan !== move.san && move.quality !== 'book' && move.quality !== 'brilliant' && move.quality !== 'great') parts.push(`${move.bestSan}!`)
  }
  const score = move.scoreAfter
  parts.push(`[%eval ${score.mate !== undefined ? `#${score.mate}` : formatScore(score).replace('+', '')}]`)
  return parts.join(' ')
}

/** Each continuous Hex segment has its own legal start position and standard PGN. */
function hexPgn(game: GameRow, src: Chess, label?: (q: Quality) => string) {
  const run = game.hex!
  let chess = new Chess(run.startFen)
  const segments: string[] = []
  let ply = 0
  const comment = (text: string) => chess.setComment([chess.getComment(), text].filter(Boolean).join(' '))
  const emit = (result: GameRow['result']) => {
    for (const [key, value] of Object.entries(src.getHeaders())) {
      if (value && key !== 'FEN' && key !== 'SetUp' && key !== 'Result') chess.setHeader(key, value)
    }
    chess.setHeader('Event', `Open Chess · Hex · ${segments.length + 1}`)
    chess.setHeader('Result', result)
    segments.push(chess.pgn())
  }
  for (const entry of run.timeline) {
    if (entry.kind === 'move') {
      chess.move(entry.move.san)
      const review = game.review?.moves[ply++]
      if (label && review) comment(moveNote(review, label))
    } else if (entry.kind === 'pick') {
      comment(entry.label)
    } else {
      if (chess.history().length) emit('*')
      chess = new Chess(entry.fen)
      comment(entry.label)
    }
  }
  emit(game.result)
  return segments.join('\n\n')
}

/**
 * The game's PGN with the review written in: each move gets its quality, the better move
 * when there was one, and the engine score as a [%eval] tag that Lichess and ChessBase read.
 */
export function annotatedPgn(game: GameRow, label: (q: Quality) => string): string {
  const src = new Chess()
  src.loadPgn(game.pgn)
  if (game.hex) return hexPgn(game, src, label)
  const review = game.review
  if (!review) return src.pgn()
  const hist = src.history({ verbose: true })
  const out = new Chess(hist[0]?.before)
  for (const [k, v] of Object.entries(src.getHeaders())) if (v) out.setHeader(k, v)
  out.setHeader('Annotator', 'Open Chess')
  hist.forEach((m, i) => {
    out.move(m.san)
    const r = review.moves[i]
    if (!r) return
    out.setComment(moveNote(r, label))
  })
  return out.pgn()
}

/** Several games as one PGN file, as stored (no annotations). */
export function gamesPgn(games: GameRow[]): string {
  return games.map((g) => {
    if (!g.hex) return g.pgn.trim()
    const chess = new Chess()
    chess.loadPgn(g.pgn)
    return hexPgn(g, chess)
  }).join('\n\n') + '\n'
}
