export type Tier = 'silver' | 'gold' | 'prismatic'
export type TierPattern = readonly [Tier, Tier, Tier]
export const TIER_NAME: Record<Tier, string> = { silver: '白银', gold: '黄金', prismatic: '棱彩' }
export const DRAFT_TURNS = [2, 10, 18] as const

const CODES = { S: 'silver', G: 'gold', P: 'prismatic' } as const
type TierCode = keyof typeof CODES

// Set 19 normal-game pattern weights, reconstructed from the published
// rounded odds. Triple silver is an additional option for this chess mode.
const PATTERN_WEIGHTS: Record<string, number> = {
  SSS: 1, SSG: 5, SSP: 5, SGG: 12, SGP: 5, SPP: 1,
  GSG: 18, GSP: 2, GGG: 22, GGP: 12, GPS: 6, GPG: 10, GPP: 1,
  PSG: 4, PSP: 1, PGG: 2, PGP: 1, PPG: 1, PPP: 1,
}

const DISTRIBUTION = Object.entries(PATTERN_WEIGHTS).map(([code, weight]) => ({
  tiers: [CODES[code[0] as TierCode], CODES[code[1] as TierCode], CODES[code[2] as TierCode]] as const,
  weight,
}))

export function drawIndex(turns: number) {
  return DRAFT_TURNS.findIndex((turn) => turn === turns)
}

export function rollTiers(draw = Math.random(), visible: readonly (Tier | undefined)[] = []): TierPattern {
  const matching = DISTRIBUTION.filter(({ tiers }) => visible.every((tier, i) => tier === undefined || tier === tiers[i]))
  const options = matching.length ? matching : DISTRIBUTION
  const total = options.reduce((sum, { weight }) => sum + weight, 0)
  let stop = Math.max(0, Math.min(1 - Number.EPSILON, draw)) * total
  for (const { tiers, weight } of options) {
    if (stop < weight) return tiers
    stop -= weight
  }
  return options[options.length - 1].tiers
}
