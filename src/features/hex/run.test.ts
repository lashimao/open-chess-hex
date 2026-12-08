import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { CARD, CARDS, POWER_BANDS, rankedOffers } from './cards'
import { applyReward, expireEchoes, promotionDebt, safeAugmentPosition, spellReplies } from './boardEffects'
import { readProfile } from './traits'
import { drawIndex, rollTiers } from './tiers'
import { canRefresh, displayedStage, isDraftTurn, newRun, pickCard, playMove, refreshCard, opponentReplies, missionFor,
  savedHexRun, stageAt, triggerAutomatic, undoHexMoves, type HexRun } from './run'

function offer(run: HexRun, ...ids: string[]): HexRun {
  return { ...run, draft: { round: run.turns, tier: CARD.get(ids[0])?.tier ?? 'silver', order: ids, shown: ids.slice(0, 3), refreshed: [false, false, false], reasons: {} } }
}

const LOSING_ROOKS = 'r2qk2r/8/8/8/8/2N5/2P5/4K3 w - - 0 11'
const MATCH = '1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6 12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5 16. O-O Ra7 17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4'

describe('Contextual automatic Hex cards', () => {
  it('has three 21-card tiers with distinct concise effects and no relocation', () => {
    expect(CARDS).toHaveLength(63)
    expect(CARD.size).toBe(CARDS.length)
    expect(new Set(CARDS.map((entry) => entry.name)).size).toBe(CARDS.length)
    for (const tier of ['silver','gold','prismatic']) {
      expect(CARDS.filter((entry) => entry.tier === tier)).toHaveLength(21)
    }
    for (const tier of ['silver','gold','prismatic']) {
      expect(new Set(CARDS.filter((entry) => entry.tier === tier).map((entry) => entry.plan.kind)).size).toBeGreaterThanOrEqual(6)
    }
    for (const entry of CARDS) {
      expect(['contract','recruit','revive','freeze','shield','curse','gate','sanctuary','bait']).toContain(entry.reward.kind)
      expect(entry.text.length).toBeLessThanOrEqual(30)
      const [lower, upper] = POWER_BANDS[entry.tier]
      expect(entry.power, entry.id).toBeGreaterThanOrEqual(lower)
      expect(entry.power, entry.id).toBeLessThanOrEqual(upper)
    }
  })

  it('shows 1-1 through 1-8 then 2-1, and drafts only at 1-3, 2-3 and 3-3', () => {
    expect(Array.from({ length: 9 }, (_, n) => stageAt(n).label)).toEqual(
      ['1-1','1-2','1-3','1-4','1-5','1-6','1-7','1-8','2-1'])
    expect(Array.from({ length: 50 }, (_, n) => n).filter(isDraftTurn).map((n) => stageAt(n).label)).toEqual(['1-3','2-3','3-3'])
    const chess = new Chess()
    chess.loadPgn(MATCH)
    let run = newRun()
    expect(run.draft).toBeNull()
    const offers: string[] = []
    for (const move of chess.history({ verbose: true })) {
      const before = run
      run = playMove(run, move.from, move.to, move.promotion)
      expect(run).not.toBe(before)
      if (!run.draft) continue
      expect(move.color).toBe('b')
      offers.push(displayedStage(run).label)
      expect(run.draft.order.every((id)=> CARD.get(id)?.tier === run.tierPattern[drawIndex(run.turns)])).toBe(true)
      run = { ...run, lastDraft: run.turns, draft: null }
    }
    expect(offers).toEqual(['1-3','2-3','3-3'])
  })

  it('keeps deterministic, relevant offers and independently refreshes all three slots', () => {
    const p = readProfile(LOSING_ROOKS, 'w', ['r','r'], [], 18)
    const ranked = rankedOffers(p, new Set(), 'prismatic')
    expect(ranked).toEqual(rankedOffers(p, new Set(), 'prismatic'))
    expect(ranked.some((entry) => entry.id === 'x-double-rook')).toBe(true)
    const even = readProfile(newRun().fen, 'w', [], [], 2)
    expect(rankedOffers(even, new Set(), 'silver').some((entry) => entry.id === 'x-double-rook')).toBe(false)
    expect(new Set(ranked.slice(0, 3).map((entry) => CARD.get(entry.id)?.reward.kind)).size).toBe(3)
    const run = offer(newRun(), ...ranked.map((entry) => entry.id))
    const next = [0,1,2].reduce(refreshCard, run)
    expect(new Set([...run.draft!.shown, ...next.draft!.shown]).size).toBe(6)
    expect(canRefresh(next, 0)).toBe(false)
    expect(refreshCard(next, 0)).toBe(next)
  })

  it('allows triple silver and triple prismatic and keeps the whole draw through undo and reload', () => {
    expect(rollTiers(0)).toEqual(['silver', 'silver', 'silver'])
    expect(rollTiers(0.999999)).toEqual(['prismatic', 'prismatic', 'prismatic'])
    const initial = newRun(undefined, 'w', rollTiers(0.999999))
    const moved = playMove(initial, 'e2', 'e4')
    const restored = savedHexRun(JSON.parse(JSON.stringify(moved)))!
    expect(restored.tierPattern).toEqual(initial.tierPattern)
    expect(undoHexMoves(restored, 1).tierPattern).toEqual(initial.tierPattern)
  })

  it('preserves previously shown tier, owned cards, board and marks from v3', () => {
    const old = pickCard(offer({ ...newRun(), turns: 2 }, 'a-knight-frost'), 'a-knight-frost')
    const legacy = { ...old, version: 3, tierPattern: undefined }
    const restored = savedHexRun(legacy)!
    expect(restored.tierPattern[0]).toBe('silver')
    expect(restored.owned).toEqual(old.owned)
    expect(restored.marks).toEqual(old.marks)
    expect(restored.fen).toBe(old.fen)
  })

  it('detects the second fallen rook and brings both original rooks back without a second choice', () => {
    const initial = { ...newRun(LOSING_ROOKS), turns: 18, grave: ['r'] as ('r')[] }
    const chosen = pickCard(offer(initial, 'x-double-rook'), 'x-double-rook')
    expect(chosen.owned[0].spent).toBe(false)
    expect(chosen.fen).toBe(initial.fen)
    const twiceLost: HexRun = { ...chosen, grave: ['r','r'] }
    const returned = triggerAutomatic(twiceLost)
    expect(new Chess(returned.fen).findPiece({color:'w',type:'r'})).toEqual(['a1','h1'])
    expect(returned.grave).toEqual([])
    expect(returned.owned[0].spent).toBe(true)
    expect(triggerAutomatic(returned)).toBe(returned)
    expect(returned.turns).toBe(18)
  })

  it('detects an actual rook capture and automatically returns both rooks before the next move', () => {
    const fen = '4k2r/8/8/8/8/2N5/1bP5/R3K3 b - - 0 11'
    const run: HexRun = { ...newRun(fen), turns: 11, grave: ['r'],
      owned: [{ id: 'x-double-rook', acquiredAt: 10, spent: false }] }
    const next = playMove(run, 'b2', 'a1')
    expect(next).not.toBe(run)
    expect(next.timeline.at(-2)?.kind).toBe('move')
    expect(next.timeline.at(-1)?.label).toContain('双车归阵')
    expect(new Chess(next.fen).findPiece({color:'w',type:'r'})).toEqual(['b1','h1'])
    expect(new Chess(next.fen).turn()).toBe('w')
  })

  it('waits if two safe home squares cannot be provided and never leaves a king under a spell check', () => {
    const occupied = 'r2qk2r/8/8/8/8/2N5/8/BNBQKN1B w - - 0 11'
    expect(applyReward(occupied, 'w', ['r','r'], {kind:'revive',piece:'r',amount:2})).toBeNull()
    const checked = '4k3/8/8/8/1b6/8/8/4K3 w - - 0 11'
    expect(applyReward(checked, 'w', ['r'], {kind:'revive',piece:'r',amount:1})).toBeNull()
    const restored = applyReward(LOSING_ROOKS, 'w', ['r','r'], {kind:'revive',piece:'r',amount:2})!
    expect(safeAugmentPosition(new Chess(restored.fen))).toBe(true)
    expect(promotionDebt(new Chess(restored.fen), 'w')).toBe(0)
  })

  it('applies a freeze, prevents the marked move, and expires after the bot moves', () => {
    const start = pickCard(offer(newRun(), 'a-knight-frost'), 'a-knight-frost')
    const square = start.marks[0].square
    expect(start.marks[0].kind).toBe('freeze')
    expect(start.fen).toBe(newRun().fen)
    const opponent = playMove(start, 'e2', 'e4')
    expect(opponentReplies(opponent)?.some((move) => move.startsWith(square))).toBe(false)
    const destination = square === 'b8' ? 'c6' : 'f6'
    expect(playMove(opponent, square, destination)).toBe(opponent)
    expect(playMove(opponent, 'e7', 'e5').marks).toEqual([])
  })

  it('protects an attacked piece but permits all legal replies to a check', () => {
    const defended = new Chess('4k3/8/8/8/8/2n5/R7/4K3 b - - 0 1')
    const replies = spellReplies(defended,[{kind:'shield', square:'a2',turns:1}])
    expect(replies).toBeDefined()
    expect(replies).not.toContain('c3a2')
    const checked = new Chess('4k3/8/8/8/8/2n5/4R3/4K3 b - - 0 1')
    expect(checked.inCheck()).toBe(true)
    expect(spellReplies(checked,[{kind:'freeze',square:'c3',turns:1}])).toBeUndefined()
  })

  it('gives Prismatic a priced queen contract while no Silver card adds a queen', () => {
    const after = pickCard(offer({...newRun(), turns:18}, 'x-queen-crown'), 'x-queen-crown')
    const board = new Chess(after.fen)
    expect(board.findPiece({type:'q',color:'w'})).toHaveLength(2)
    expect(safeAugmentPosition(board)).toBe(true)
    expect(board.findPiece({type:'n',color:'w'})).toHaveLength(1)
    expect(CARDS.filter((entry) => entry.tier === 'silver').some((c) => c.reward.kind === 'contract')).toBe(false)
  })

  it('summons an echo, lets it play a normal turn, then removes it without adding it to the grave', () => {
    const fen = '4k2r/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const start = pickCard(offer(newRun(fen), 'a-front-knight'), 'a-front-knight')
    const knight = start.echoes[0]
    expect(knight.turns).toBe(1)
    expect(new Chess(start.fen).get(knight.square)?.type).toBe('n')
    const white = playMove(start, knight.square, 'c3')
    expect(white.echoes[0].square).toBe('c3')
    const black = playMove(white, 'h8', 'h7')
    expect(black.echoes).toEqual([])
    expect(black.grave).toEqual([])
    expect(new Chess(black.fen).get('c3')).toBeUndefined()
    expect(black.timeline.at(-1)?.label).toContain('消散')
  })

  it('does not expire an echo that is protecting a king from an invalid position', () => {
    const fen = '4k3/8/8/8/4R3/8/4r3/4K3 w - - 0 1'
    const expired = expireEchoes(fen, [{ square:'e4', turns:0 }])
    expect(expired.fen).toBe(fen)
    expect(expired.removed).toEqual([])
  })

  it('restricts normal landings or captures via fixed sigils and curses', () => {
    const board = new Chess('4k3/8/8/8/4p3/2N5/8/4K3 b - - 0 1')
    expect(spellReplies(board,[{kind:'gate',square:'e3',turns:1}])).not.toContain('e4e3')
    const targeting = new Chess('4k3/8/8/8/2p5/3N4/8/4K3 b - - 0 1')
    const curse = spellReplies(targeting,[{kind:'curse',square:'c4',turns:1}])
    expect(curse).toContain('c4c3')
    expect(curse).not.toContain('c4d3')
  })

  it('unlocks beacon cards only by reaching the displayed square with a normal move', () => {
    const chosen = pickCard(offer(newRun(), 'a-queen-frost'), 'a-queen-frost')
    const active = chosen.owned[0]
    expect(active.beacon).toBeDefined()
    expect(missionFor(chosen, active).ready).toBe(false)
    const planned = new Chess(chosen.fen).moves({verbose:true}).find((move) => move.to === active.beacon)!
    const advance = playMove(chosen, planned.from, planned.to, planned.promotion)
    expect(advance.marks).toEqual([])
    const next = playMove(advance, 'g8', 'f6')
    expect(next.owned[0].spent).toBe(true)
    expect(next.marks).toHaveLength(3)
    expect(next.marks[0].kind).toBe('gate')
  })

  it('recharges a pulse exactly twice and restores counts through undo', () => {
    let run = pickCard(offer({...newRun(), turns:3}, 'a-rook-frost'), 'a-rook-frost')
    const moves = ['e2e4','e7e5','g1f3','b8c6','f1c4','g8f6','d2d3','f8c5','c2c3','d7d6']
    for (const uci of moves) {
      run = playMove(run, uci.slice(0,2), uci.slice(2))
    }
    const triggers = run.timeline.filter((event) => event.kind === 'cast' && event.cardId === 'a-rook-frost')
    expect(triggers).toHaveLength(2)
    expect(run.owned[0]).toMatchObject({uses:2,spent:true})
    const rewound = undoHexMoves(run,3)
    expect(rewound.owned[0]).toMatchObject({uses:1,spent:false})
  })

  it('turns a real bait capture against the capturing piece, with no phantom pawn added to the grave', () => {
    const fen = '4k2r/8/8/8/5b2/8/8/4K3 w - - 0 1'
    const planted = pickCard(offer(newRun(fen), 'a-pawn-frost'), 'a-pawn-frost')
    expect(planted.echoes[0]).toMatchObject({square:'d2',trap:{kind:'curse',turns:1}})
    const white = playMove(planted, 'e1', 'e2')
    const capture = playMove(white, 'f4', 'd2')
    expect(capture.echoes).toEqual([])
    expect(capture.grave).toEqual([])
    expect(capture.marks).toEqual([{kind:'curse',square:'d2',turns:1}])
    expect(capture.timeline.at(-1)?.label).toContain('诱饵反制')
    expect(undoHexMoves(capture,1).echoes[0].square).toBe('d2')
  })

  it('keeps a legacy board and deactivates old movement cards and obsolete drafts', () => {
    const before = newRun()
    const migrated = savedHexRun({...before, version: 1, owned: [{id:'shift',balance:2}],
      draft: {round:0,order:['shift'],shown:['shift'],refreshed:[false]}})
    expect(migrated?.fen).toBe(before.fen)
    expect(migrated?.owned).toEqual([])
    expect(migrated?.draft).toBeNull()
  })
})
