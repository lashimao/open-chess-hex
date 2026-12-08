import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { HexRules } from './HexRules'
import { newRun, pickCard, type HexRun } from './run'
import { historyThrough, parseSavedGame } from '../review/analyze'
import { annotatedPgn } from '../review/pgnExport'
import type { GameRow } from '../../db/db'

const ROOKS = 'r2qk2r/8/8/8/8/2N5/2P5/4K3 w - - 0 11'

function withRooks(player: 'w' | 'b') {
  const chess = new Chess(ROOKS)
  const fen = player === 'w' ? chess.fen() : '4k3/2p5/2n5/8/8/8/8/R2QK2R b - - 0 11'
  const run: HexRun = { ...newRun(fen, player), turns: 18, grave: ['r','r'],
    draft: { round: 18, tier: 'prismatic', order: ['x-double-rook'], shown: ['x-double-rook'], refreshed: [false,false,false], reasons: {} } }
  return new HexRules(pickCard(run, 'x-double-rook'))
}

describe('Automatic Hex in standard Open Chess', () => {
  it('applies effects for both sides, then the original board plays normal chess moves', () => {
    const white = withRooks('w')
    expect(white.chess.get('a1')?.type).toBe('r')
    expect(white.push('a1a2')).toBe(true)
    expect(white.chess.turn()).toBe('b')
    const black = withRooks('b')
    expect(black.chess.get('a8')?.color).toBe('b')
    expect(black.push('a8a7')).toBe(true)
    expect(black.turn).toBe('w')
  })

  it('keeps auto effects in the normal replay and exports legal PGN', () => {
    const rules = withRooks('w')
    rules.push('a1a2')
    const row: GameRow = { id: 'test-hex', updatedAt: 1, source: 'bot', date: 1,
      white: 'White', black: 'Black', result: '1-0', pgn: rules.chess.pgn(), hex: rules.run }
    const parsed = parseSavedGame(row)
    expect(parsed.moves.map((m) => m.san)).toEqual(['Ra2'])
    expect(parsed.hexAt?.[0]?.join()).toContain('双车归阵')
    expect(historyThrough(parsed, 1).moves).toEqual(['a1a2'])
    new Chess().loadPgn(annotatedPgn(row, (q) => q))
  })
})
