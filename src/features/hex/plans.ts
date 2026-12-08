import type { Color, Move, Square } from 'chess.js'
import { inCentre, otherSide, ownRank, PIECE_NAMES, type Material } from './boardEffects'
import type { Profile } from './traits'

export type Plan =
  | { kind: 'now' }
  | { kind: 'ritual'; steps: number }
  | { kind: 'hunt'; count: number; victim?: Material }
  | { kind: 'combo'; count: number }
  | { kind: 'answer'; victim?: Material }
  | { kind: 'beacon' }
  | { kind: 'pulse'; steps: number; times: 2 }

export const PLAN_NAME: Record<Plan['kind'], string> = {
  now: '即时', ritual: '蓄力', hunt: '狩猎', combo: '连招', answer: '反击', beacon: '占领', pulse: '充能',
}

export function planMultiplier(plan: Plan) {
  switch (plan.kind) {
    case 'now': return 1
    case 'ritual': return Math.max(.68, 1 - .08 * plan.steps)
    case 'hunt': return plan.count > 1 ? .76 : .85
    case 'combo': return .76
    case 'answer': return .83
    case 'beacon': return .88
    case 'pulse': return (1 - .08 * plan.steps) * 1.58
  }
}

export function planUses(plan: Plan) { return plan.kind === 'pulse' ? plan.times : 1 }

/** A beacon needs an ordinary, reachable quiet move; the player decides whether to take it. */
export function beaconFor(profile: Profile): Square | undefined {
  if (profile.board.turn() !== profile.player) return undefined
  const foe = otherSide(profile.player)
  const moves = profile.board.moves({ verbose: true })
    .filter((move) => !move.captured && !move.promotion && move.piece !== 'k' &&
      !profile.board.isAttacked(move.to, foe) && (inCentre(move.to) || ownRank(move.to, profile.player) >= 4))
  moves.sort((a, b) => Number(inCentre(b.to)) - Number(inCentre(a.to)) ||
    ownRank(b.to, profile.player) - ownRank(a.to, profile.player) || a.to.localeCompare(b.to))
  return moves[0]?.to
}

export function planProgress(plan: Plan, moves: readonly Move[], player: Color, beacon?: Square) {
  let current = 0
  let goal = 1
  const own = moves.filter((move) => move.color === player)
  switch (plan.kind) {
    case 'now': current = 1; break
    case 'ritual':
    case 'pulse': current = own.length; goal = plan.steps; break
    case 'hunt':
      current = own.filter((move) => move.captured && (!plan.victim || move.captured === plan.victim)).length
      goal = plan.count
      break
    case 'combo':
      current = new Set(own.filter((move) => move.captured).map((move) => move.piece)).size
      goal = plan.count
      break
    case 'answer':
      current = Number(moves.some((move) => move.color !== player && move.captured &&
        (!plan.victim || move.captured === plan.victim)))
      break
    case 'beacon':
      current = Number(!!beacon && own.some((move) => move.to === beacon))
      break
  }
  const text = plan.kind === 'beacon' && current < goal ? `走到 ${beacon ?? '亮格'}` : `${Math.min(current, goal)}/${goal}`
  return { ready: current >= goal, text }
}

export function planAvailable(plan: Plan, profile: Profile): boolean {
  if (plan.kind === 'beacon') return !!beaconFor(profile)
  if (plan.kind === 'answer' && plan.victim) return profile.count(plan.victim) > 0
  if (plan.kind === 'combo') {
    return profile.board.board().flat().filter((piece) => piece?.color === profile.player).length >= plan.count + 1
  }
  return true
}

export function planHint(plan: Plan, profile: Profile): string | undefined {
  if (plan.kind === 'beacon') return `目标格 ${beaconFor(profile) ?? '—'}`
  if (plan.kind === 'answer' && plan.victim) return `保护${PIECE_NAMES[plan.victim]}的后手`
  return undefined
}
