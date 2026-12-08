import { Chess, type Move } from 'chess.js'
import { ChessRules } from '../../chess/useGame'
import { START_FEN, playUci } from '../../chess/util'
import { endOfRun, pickCard, playMove, recentPosition, refreshCard, undoHexMoves, type HexRun } from './run'

/** Position on either side of each normal move, and the position after any cards at that ply. */
export function hexHistory(run: HexRun) {
  const fens = [run.startFen || START_FEN]
  const moves: Move[] = []
  for (const entry of run.timeline) {
    if (entry.kind === 'move') {
      moves.push(entry.move)
      fens.push(entry.fen)
    } else if (entry.kind === 'cast') {
      fens[fens.length - 1] = entry.fen
    }
  }
  return { moves, fens }
}

/** The existing chess game controller can play, browse and undo Hex positions. */
export class HexRules extends ChessRules {
  constructor(public run: HexRun) {
    super(new Chess(run.startFen), run.startFen)
    this.update(run)
  }

  private update(run: HexRun) {
    this.run = run
    const { moves, fens } = hexHistory(run)
    this.history.splice(0, this.history.length, ...moves)
    this.moves.splice(0, this.moves.length, ...moves.map((move) => move.lan))
    this.sans.splice(0, this.sans.length, ...moves.map((move) => move.san))
    this.fens.splice(0, this.fens.length, ...fens)
    const segment = recentPosition(run)
    this.chess = new Chess(segment.startFen)
    for (const move of segment.moves) playUci(this.chess, move.lan)
  }

  override play(from: string, to: string, promotion?: string): Move | null {
    const next = playMove(this.run, from, to, promotion)
    if (next === this.run) return null
    this.update(next)
    return this.history.at(-1) ?? null
  }

  override end() { return endOfRun(this.run) }

  override undo(plies = 1) { this.update(undoHexMoves(this.run, plies)) }

  choose(id: string) { return new HexRules(pickCard(this.run, id)) }
  refresh(slot: number) { return new HexRules(refreshCard(this.run, slot)) }
}
