import { Chess, type Color, type Move, type Square } from 'chess.js'
import { START_FEN, epd, gameResultText, uciOf } from '../../chess/util'
import { CARD, hasReserves, rankedOffers } from './cards'
import { applyReward, baitBacklash, echoesAfterMove, expireEchoes, isEchoCapture, marksAfterMove, repairLegacyPosition, spellReplies, PIECE_NAMES, WARD_NAME, type Echo, type HexMark, type Material } from './boardEffects'
import { readProfile } from './traits'
import { beaconFor, planProgress, planUses } from './plans'
import { DRAFT_TURNS, drawIndex, rollTiers, type Tier, type TierPattern } from './tiers'

export const HEX_STORAGE = 'open-chess.hex.v1'
export const HEX_ROUNDS = 8
export { DRAFT_TURNS } from './tiers'
export const HEX_VERSION = 6

export function stageAt(completed: number) {
  const stage = Math.floor(completed / HEX_ROUNDS) + 1
  const round = completed % HEX_ROUNDS + 1
  return { stage, round, label: `${stage}-${round}` }
}

export function isDraftTurn(turns: number) { return DRAFT_TURNS.some((turn) => turn === turns) }

interface Draft {
  round: number
  tier: Tier
  order: string[]
  shown: string[]
  refreshed: boolean[]
  reasons: Record<string, string>
}

export interface OwnedCard {
  id: string
  acquiredAt: number
  spent: boolean
  anchor?: number
  uses?: number
  beacon?: Square
}

interface CardEvent {
  kind: 'pick' | 'cast'
  fen: string
  label: string
  cardId?: string
  returned?: Material[]
  marks?: HexMark[]
  echoes?: Echo[]
  expired?: Square[]
  beacon?: Square
  missionId?: string
  uses?: number
  /** Retained solely to replay saves from before automatic cards. */
  target?: { square?: Square; from?: Square; piece?: Material; payment?: Square[] }
}

export type HexEvent = CardEvent | { kind: 'move'; fen: string; label: string; move: Move }

export interface HexRun {
  version: number
  tierPattern: TierPattern
  startFen: string
  player: Color
  fen: string
  turns: number
  grave: Material[]
  owned: OwnedCard[]
  marks: HexMark[]
  echoes: Echo[]
  timeline: HexEvent[]
  draft: Draft | null
  lastDraft: number
  lastAuto: number
  resigned: boolean
}

const normalMoves = (run: HexRun) => run.timeline.flatMap((entry) => entry.kind === 'move' ? [entry.move] : [])
const profile = (run: HexRun) => readProfile(run.fen, run.player, run.grave, normalMoves(run), run.turns)

export function missionFor(run: HexRun, entry: OwnedCard) {
  const card = CARD.get(entry.id)
  if (!card) return { ready: false, text: '' }
  const anchor = entry.anchor ?? run.timeline.findLastIndex((event) => event.kind === 'pick' && event.cardId === entry.id) + 1
  const moves = run.timeline.slice(anchor).flatMap((event) => event.kind === 'move' ? [event.move] : [])
  return planProgress(card.plan, moves, run.player, entry.beacon)
}

export function displayedStage(run: HexRun) {
  const waitingForReply = new Chess(run.fen).turn() !== run.player
  return stageAt(Math.max(0, run.turns - Number(waitingForReply)))
}

function makeDraft(run: HexRun): Draft | null {
  const context = profile(run)
  const held = new Set(run.owned.map((o) => o.id))
  const tier = run.tierPattern[drawIndex(run.turns)]
  if (!tier) return null
  let ranked = rankedOffers(context, held, tier)
  // If the board no longer supports six different new cards, an eligible
  // already-spent option can return. An active effect can't be picked twice.
  if (ranked.length < 6) {
    const waiting = new Set(run.owned.filter((entry) => !entry.spent).map((entry) => entry.id))
    const used = new Set(ranked.map((entry) => entry.id))
    ranked = [...ranked, ...rankedOffers(context, waiting, tier).filter((entry) => !used.has(entry.id))].slice(0, 6)
  }
  if (!ranked.length) return null
  const order = ranked.map((entry) => entry.id)
  return {
    round: run.turns, tier, order, shown: order.slice(0, 3), refreshed: [false, false, false],
    reasons: Object.fromEntries(ranked.map((entry) => [entry.id, entry.reason])),
  }
}

export function newRun(startFen = START_FEN, player: Color = 'w', tierPattern = rollTiers()): HexRun {
  return {
    version: HEX_VERSION, tierPattern, startFen, player, fen: new Chess(startFen).fen(), turns: 0, grave: [], owned: [], marks: [], echoes: [],
    timeline: [], draft: null, lastDraft: -1, lastAuto: -1, resigned: false,
  }
}

/** Preserve shown tiers when updating a game from the fixed-tier build. */
function observedTiers(state: HexRun): (Tier | undefined)[] {
  const observed: (Tier | undefined)[] = []
  let playerMoves = 0
  for (const event of state.timeline) {
    if (event.kind === 'move' && event.move.color === state.player) playerMoves++
    if (event.kind === 'pick' && event.cardId) {
      const writtenStage = /^([123])-3(?: |$)/.exec(event.label)
      const index = writtenStage ? Number(writtenStage[1]) - 1 : drawIndex(playerMoves)
      if (index >= 0) observed[index] = CARD.get(event.cardId)?.tier
    }
  }
  const index = state.draft ? drawIndex(state.draft.round) : -1
  if (index >= 0) observed[index] = CARD.get(state.draft?.shown[0] ?? '')?.tier
  return observed
}

export function savedHexRun(value: unknown): HexRun | null {
  if (!value || typeof value !== 'object') return null
  const state = value as HexRun
  try {
    if (!Number.isInteger(state.turns) || state.turns < 0 || !Array.isArray(state.owned) ||
        !Array.isArray(state.timeline) || !Array.isArray(state.grave)) return null
    const startFen = state.startFen || START_FEN
    new Chess(startFen)
    const live = new Chess(state.fen)
    const player: Color = state.player === 'b' ? 'b' : 'w'
    const base = { ...state, startFen, player, marks: Array.isArray(state.marks) ? state.marks : [],
      echoes: Array.isArray(state.echoes) ? state.echoes : [] }
    const hasPattern = Array.isArray(state.tierPattern) && state.tierPattern.length === 3
    if (state.version === HEX_VERSION && hasPattern) return base
    if (state.version >= 3 && state.version <= HEX_VERSION) {
      const tierPattern = hasPattern ? state.tierPattern : rollTiers(Math.random(), observedTiers(base))
      const migrated: HexRun = {
        ...base, version: HEX_VERSION, tierPattern, draft: null,
        owned: base.owned.filter((entry) => CARD.has(entry.id)),
      }
      if (state.version < HEX_VERSION && migrated.owned.some((entry) => !entry.spent)) {
        const context = profile(migrated)
        migrated.owned = migrated.owned.map((entry) => {
          if (entry.spent) return entry
          const card = CARD.get(entry.id)
          return { ...entry, anchor: migrated.timeline.length,
            beacon: card?.plan.kind === 'beacon' ? beaconFor(context) : undefined }
        })
      }
      if (state.draft) {
        const tier = tierPattern[drawIndex(state.draft.round)]
        const original = state.version === HEX_VERSION && state.draft.order.every((id) => CARD.get(id)?.tier === tier)
        const renewed = original && tier ? { ...state.draft, tier } : makeDraft(migrated)
        if (renewed) migrated.draft = { ...renewed, refreshed: state.draft.refreshed }
      }
      return migrated
    }

    // Keep the board and normal moves. All prior manual powers, including
    // teleport/swap, stay retired; an old open draft is replaced by the new stage rule.
    const repaired = repairLegacyPosition(state.fen, player)
    const upgraded: HexRun = {
      ...state, startFen, player, version: HEX_VERSION, tierPattern: rollTiers(), fen: repaired.fen,
      owned: [], marks: [], echoes: [], draft: null, lastAuto: -1, lastDraft: -1,
      timeline: repaired.removed.length > 0 ? [...state.timeline, {
        kind: 'cast', fen: repaired.fen, label: `旧棋局兼容修复 · 移除 ${repaired.removed.join('、')} 兵`,
      }] : state.timeline,
    }
    if (isDraftTurn(upgraded.turns) && live.turn() === player && !endOfRun(upgraded)) upgraded.draft = makeDraft(upgraded)
    return upgraded
  } catch {
    return null
  }
}

export function canRefresh(run: HexRun, slot: number): boolean {
  const draft = run.draft
  return !!draft && Number.isInteger(slot) && slot >= 0 && slot < draft.shown.length &&
    !draft.refreshed[slot] && draft.order.length > 3 + draft.refreshed.filter(Boolean).length
}

export function refreshCard(run: HexRun, slot: number): HexRun {
  const draft = run.draft
  if (!draft || !canRefresh(run, slot)) return run
  const index = 3 + draft.refreshed.filter(Boolean).length
  const shown = [...draft.shown]
  const refreshed = [...draft.refreshed]
  const order = [...draft.order]
  const otherPlans = new Set(shown.flatMap((id, i) => i !== slot ? [CARD.get(id)?.plan.kind] : []))
  const different = order.findIndex((id, i) => i >= index && !otherPlans.has(CARD.get(id)?.plan.kind))
  if (different > index) [order[index], order[different]] = [order[different], order[index]]
  shown[slot] = order[index]
  refreshed[slot] = true
  return { ...run, draft: { ...draft, order, shown, refreshed } }
}

function choose(run: HexRun, id: string, previousBeacon?: Square): HexRun {
  const card = CARD.get(id)
  if (!card) return run
  const beacon = card.plan.kind === 'beacon' ? previousBeacon ?? beaconFor(profile(run)) : undefined
  const entry: OwnedCard = { id, acquiredAt: run.turns, anchor: run.timeline.length + 1, uses: 0, spent: false, beacon }
  return {
    ...run, owned: [...run.owned.filter((o) => o.id !== id), entry], draft: null, lastDraft: run.turns,
    timeline: [...run.timeline, { kind: 'pick', cardId: id, fen: run.fen, beacon,
      label: `${stageAt(run.turns).label} · 选取「${card.name}」${beacon ? ` · 目标 ${beacon}` : ''}` }],
  }
}

export function pickCard(run: HexRun, id: string): HexRun {
  if (!run.draft?.shown.includes(id) || !CARD.has(id)) return run
  return triggerAutomatic(choose(run, id))
}

function removeFromGrave(grave: Material[], returned: readonly Material[]) {
  const updated = [...grave]
  for (const piece of returned) {
    const index = updated.indexOf(piece)
    if (index >= 0) updated.splice(index, 1)
  }
  return updated
}

/** At most one automatic proc per player turn. An effect without a safe slot stays pending. */
export function triggerAutomatic(run: HexRun): HexRun {
  if (run.draft || run.lastAuto === run.turns || !run.owned.some((o) => !o.spent)) return run
  const context = profile(run)
  if (context.board.turn() !== run.player || context.board.isCheck() || endOfRun(run)) return run
  for (const owned of run.owned) {
    if (owned.spent) continue
    const card = CARD.get(owned.id)
    if (!card || !hasReserves(card, context)) continue
    if (card.plan.kind === 'beacon' && !owned.beacon) {
      const square = beaconFor(context)
      if (square) return {
        ...run, owned: run.owned.map((entry) => entry === owned ? { ...entry, beacon: square } : entry),
        timeline: [...run.timeline, { kind: 'cast', fen: run.fen, beacon: square, missionId: owned.id,
          label: `「${card.name}」 · 目标格 ${square}` }],
      }
    }
    if (!missionFor(run, owned).ready) continue
    const result = applyReward(run.fen, run.player, run.grave, card.reward)
    if (!result) continue
    const uses = (owned.uses ?? 0) + 1
    return {
      ...run, fen: result.fen, lastAuto: run.turns, marks: [...run.marks, ...(result.marks ?? [])],
      echoes: [...run.echoes, ...(result.echoes ?? [])],
      grave: removeFromGrave(run.grave, result.returned),
      owned: run.owned.map((entry) => entry === owned ? {
        ...entry, uses, spent: uses >= planUses(card.plan), anchor: run.timeline.length + 1,
      } : entry),
      timeline: [...run.timeline, { kind: 'cast', cardId: card.id, fen: result.fen, uses,
        returned: result.returned, marks: result.marks, echoes: result.echoes, label: `「${card.name}」 · ${result.summary}` }],
    }

  }
  return run
}

function recordMove(run: HexRun, move: Move): HexRun {
  const captured = move.color !== run.player && move.captured && move.captured !== 'k' && !isEchoCapture(run.echoes, move) ? move.captured : null
  return {
    ...run, turns: run.turns + Number(move.color === run.player), fen: move.after,
    grave: captured ? [...run.grave, captured] : run.grave,
    marks: marksAfterMove(run.marks, move, run.player),
    echoes: echoesAfterMove(run.echoes, move, run.player),
    timeline: [...run.timeline, { kind: 'move', move, fen: move.after, label: move.san }],
  }
}

function finishEchoTurn(run: HexRun): HexRun {
  if (!run.echoes.some((echo) => echo.turns <= 0) || new Chess(run.fen).turn() !== run.player) return run
  const expired = expireEchoes(run.fen, run.echoes)
  if (!expired.removed.length) return run
  return {
    ...run, fen: expired.fen,
    echoes: run.echoes.filter((echo) => !expired.removed.includes(echo.square)),
    timeline: [...run.timeline, { kind: 'cast', fen: expired.fen, expired: expired.removed,
      label: `${expired.removed.join('、')} 的幻影消散` }],
  }
}

function withDraft(run: HexRun): HexRun {
  if (!isDraftTurn(run.turns) || run.lastDraft === run.turns || new Chess(run.fen).turn() !== run.player || endOfRun(run)) return run
  const draft = makeDraft(run)
  return draft ? { ...run, draft } : run
}

export function opponentReplies(run: HexRun) {
  const board = new Chess(run.fen)
  return board.turn() === run.player ? undefined : spellReplies(board, run.marks)
}

export function playMove(run: HexRun, from: string, to: string, promotion?: string): HexRun {
  if (run.draft || endOfRun(run)) return run
  const board = new Chess(run.fen)
  try {
    const move = board.move({ from, to, promotion })
    const replies = opponentReplies(run)
    if (replies && !replies.includes(move.lan)) return run
    const recorded = recordMove(run, move)
    const mark = baitBacklash(run.echoes, move, run.player)
    const reacted: HexRun = mark ? {
      ...recorded, marks: [...recorded.marks, mark],
      timeline: [...recorded.timeline, { kind: 'cast', fen: recorded.fen, marks: [mark],
        label: `诱饵反制 · ${WARD_NAME[mark.kind]} ${mark.square}` }],
    } : recorded
    return withDraft(triggerAutomatic(finishEchoTurn(reacted)))
  } catch {
    return run
  }
}

export function recentPosition(run: HexRun) {
  const lastCast = run.timeline.findLastIndex((entry) => entry.kind === 'cast' && !entry.marks?.length)
  return {
    startFen: run.timeline[lastCast]?.fen ?? run.startFen,
    moves: run.timeline.slice(lastCast + 1).flatMap((entry) => entry.kind === 'move' ? [entry.move] : []),
  }
}

export function endOfRun(run: HexRun) {
  if (run.resigned) return { result: run.player === 'w' ? '0-1' : '1-0', reason: 'resign' } as const
  const classical = gameResultText(new Chess(run.fen))
  if (classical) return classical
  const pos = recentPosition(run)
  const key = epd(run.fen)
  const occurrences = Number(epd(pos.startFen) === key) + pos.moves.filter((move) => epd(move.after) === key).length
  return occurrences < 3 ? null : ({ result: '1/2-1/2', reason: 'repetition' } as const)
}

export function engineHistory(run: HexRun) {
  const pos = recentPosition(run)
  return { startFen: pos.startFen, moves: pos.moves.map(uciOf) }
}

/** Replay the actual effect events along with the retained moves, without duplicating a proc. */
export function undoHexMoves(run: HexRun, count: number): HexRun {
  const moveIndices = run.timeline.flatMap((entry, i) => entry.kind === 'move' ? [i] : [])
  const cutoff = moveIndices[Math.max(0, moveIndices.length - count)]
  if (cutoff === undefined) return run
  let restored = newRun(run.startFen, run.player, run.tierPattern)
  for (const entry of run.timeline.slice(0, cutoff)) {
    if (entry.kind === 'move') {
      restored = recordMove(restored, entry.move)
    } else if (entry.kind === 'pick' && entry.cardId && CARD.has(entry.cardId)) {
      restored = choose(restored, entry.cardId, entry.beacon)
    } else if (entry.kind === 'cast') {
      const modern = !!entry.cardId && CARD.has(entry.cardId)
      const returned = entry.returned ?? (entry.cardId === 'grave'
        ? [entry.target?.piece ?? restored.grave.find((p) => entry.label.includes(`· ${PIECE_NAMES[p]} →`))].filter((p): p is Material => !!p)
        : [])
      restored = {
        ...restored, fen: entry.fen, grave: removeFromGrave(restored.grave, returned),
        marks: [...restored.marks, ...(entry.marks ?? [])],
        echoes: [...restored.echoes.filter((echo) => !entry.expired?.includes(echo.square)), ...(entry.echoes ?? [])],
        lastAuto: modern ? restored.turns : restored.lastAuto,
        owned: restored.owned.map((owner) => {
          if (owner.id === entry.missionId) return { ...owner, beacon: entry.beacon }
          if (owner.id !== entry.cardId) return owner
          const card = CARD.get(owner.id)
          const uses = entry.uses ?? (card ? planUses(card.plan) : 1)
          return { ...owner, uses, spent: !card || uses >= planUses(card.plan), anchor: restored.timeline.length + 1 }
        }),
        timeline: [...restored.timeline, entry],
      }
    } else {
      restored = { ...restored, timeline: [...restored.timeline, entry] }
    }
  }
  return withDraft(restored)
}
