import { Chess, type Color, type Move } from 'chess.js'
import { inCentre, otherSide, ownRank, passedPawns, VALUE, type Material } from './boardEffects'

export type Trait = '兵线' | '骑兵' | '双象' | '车阵' | '守势' | '续战'

export interface Profile {
  readonly board: Chess
  readonly player: Color
  readonly turns: number
  readonly ownMoves: readonly Move[]
  readonly foeMoves: readonly Move[]
  readonly deficit: number
  readonly castled: boolean
  readonly advancedPawns: number
  readonly centralPawns: number
  readonly passed: number
  readonly openFiles: number
  readonly centreKnight: boolean
  count(piece: Material): number
  lost(piece: Material): number
  moves(piece: Material): number
  takes(piece?: Material): number
  weight(trait: Trait): number
}

export function readProfile(fen: string, player: Color, grave: readonly Material[], moves: readonly Move[], turns: number): Profile {
  const board = new Chess(fen)
  const ownMoves = moves.filter((move) => move.color === player)
  const foeMoves = moves.filter((move) => move.color !== player)
  const count = (piece: Material) => board.findPiece({ type: piece, color: player }).length
  const lost = (piece: Material) => grave.filter((p) => p === piece).length
  const moved = (piece: Material) => ownMoves.slice(-14).filter((m) => m.piece === piece).length
  const takes = (piece?: Material) => ownMoves.filter((m) => m.captured && (!piece || m.piece === piece)).length
  const ownPawns = board.findPiece({ type: 'p', color: player })
  const advancedPawns = ownPawns.filter((p) => ownRank(p, player) >= 4).length
  const centralPawns = ownPawns.filter((p) => 'de'.includes(p[0]) && ownRank(p, player) >= 3).length
  const openFiles = 8 - new Set(ownPawns.map((square) => square[0])).size
  const passed = passedPawns(board, player).length
  const centreKnight = board.findPiece({ type: 'n', color: player }).some(inCentre)
  const castled = ownMoves.some((move) => move.san.startsWith('O-O'))
  const deficit = (Object.entries(VALUE) as [Material, number][]).reduce((sum, [piece, value]) =>
    sum + value * (board.findPiece({ type: piece, color: otherSide(player) }).length - count(piece)), 0)
  const weighting: Record<Trait, number> = {
    兵线: 2 * centralPawns + advancedPawns + 2 * passed,
    骑兵: Math.min(8, 2 * moved('n')) + 3 * Number(centreKnight),
    双象: Math.min(8, 2 * moved('b')) + Number(count('b') === 2),
    车阵: Math.min(10, 2 * moved('r')) + 2 * openFiles + 2 * lost('r'),
    守势: 4 * Number(castled) + Math.min(5, foeMoves.slice(-6).filter((m) => /[+#]/.test(m.san)).length * 2),
    续战: Math.max(0, Math.min(12, deficit * 1.7)) + Math.min(6, grave.length),
  }
  return { board, player, turns, ownMoves, foeMoves, deficit, castled, advancedPawns, centralPawns, passed,
    openFiles, centreKnight, count, lost, moves: moved, takes, weight: (trait) => weighting[trait] }
}
