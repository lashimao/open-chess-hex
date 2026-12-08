import { applyReward, PIECE_NAMES, VALUE, type Material, type Reward } from './boardEffects'
import { planAvailable, planHint, planMultiplier, type Plan } from './plans'
import type { Profile, Trait } from './traits'
import type { Tier } from './tiers'
export { TIER_NAME } from './tiers'

export interface Card {
  id: string
  tier: Tier
  name: string
  trait: Trait
  text: string
  reward: Reward
  plan: Plan
  power: number
}

/** Design budgets in approximate pawn equivalents, before positional variance. */
export const POWER_BANDS: Record<Tier, readonly [number, number]> = {
  silver: [.88, 1.75], gold: [2.2, 3.45], prismatic: [4.2, 6.4],
}

export function rewardPower(reward: Reward, delay: number) {
  const duration = [0, 1, 1.75, 2.35]
  let power: number
  if (reward.kind === 'bait') {
    power = VALUE[reward.piece] * [0,.34,.48,.61,.69][reward.echoTurns] + .71 * [0,1,1.75,2.35][reward.duration]
  } else if (reward.kind === 'contract') {
    power = VALUE[reward.to] - VALUE[reward.from] - VALUE[reward.sacrifice]
  } else if ('piece' in reward) {
    const lifetime = reward.echoTurns ? [0, .34, .48, .61, .69][reward.echoTurns] : 1
    power = VALUE[reward.piece] * reward.amount * lifetime
  } else if ('zone' in reward) {
    power = (reward.kind === 'gate' ? .5 : .64) * reward.amount * duration[reward.duration]
  } else {
    const size = reward.pieces.reduce((sum, piece) => sum + Math.min(5, VALUE[piece]), 0) / reward.pieces.length
    const perPiece = reward.kind === 'freeze' ? .85 + .11 * size
      : reward.kind === 'shield' ? .43 + .16 * size : .61 + .105 * size
    power = perPiece * reward.amount * duration[reward.duration]
  }
  return Math.round(power * Math.max(.68, 1 - .08 * delay) * 100) / 100
}

function card(id: string, name: string, trait: Trait, text: string, reward: Reward, trigger: number | Plan = 0): Card {
  const plan: Plan = typeof trigger !== 'number' ? trigger : trigger ? { kind: 'ritual', steps: trigger } : { kind: 'now' }
  const power = Math.round(rewardPower(reward, 0) * planMultiplier(plan) * 100) / 100
  const tier = power >= POWER_BANDS.prismatic[0] ? 'prismatic' : power >= POWER_BANDS.gold[0] ? 'gold' : 'silver'
  return { id, name, trait, text, reward, plan, power, tier }
}
const revive = (piece: Material, amount: 1 | 2 = 1, echoTurns?: number): Reward => ({ kind: 'revive', piece, amount, echoTurns })
const summon = (piece: Material, amount: 1 | 2 = 1, echoTurns?: number): Reward => ({ kind: 'recruit', piece, amount, echoTurns })
const ward = (kind: 'freeze' | 'shield' | 'curse', pieces: readonly Material[], amount = 1, duration = 1): Reward => ({ kind, pieces, amount, duration })
const sigil = (kind: 'gate' | 'sanctuary', zone: 'centre' | 'flank' | 'home', amount: number, duration = 1): Reward => ({ kind, zone, amount, duration })

const bait = (piece: 'p' | 'n' | 'r', echoTurns: number, backlash: 'freeze' | 'curse', duration: number): Reward =>
  ({ kind: 'bait', piece, echoTurns, backlash, duration })
const hunt = (count: number, victim?: Material): Plan => ({ kind: 'hunt', count, victim })
const combo = (count: number): Plan => ({ kind: 'combo', count })
const answer = (victim?: Material): Plan => ({ kind: 'answer', victim })
const beacon: Plan = { kind: 'beacon' }
const pulse = (steps: number): Plan => ({ kind: 'pulse', steps, times: 2 })

export const CARDS: Card[] = [
  card('a-pawn-frost', '空壳诱饵', '兵线', '诱饵兵留两回合，吃它缴械一回合。', bait('p',2,'curse',1)),
  card('a-knight-frost', '绊马索', '骑兵', '冻住对方 1 马，持续 1 回合。', ward('freeze',['n'])),
  card('a-bishop-frost', '战利口粮', '续战', '吃两子后，补充两兵。', summon('p',2),hunt(2)),
  card('a-rook-frost', '充能骑纹', '骑兵', '每走两步给马护盾一回合，共两次。', ward('shield',['n']),pulse(2)),
  card('a-queen-frost', '落子封阵', '守势', '走到亮格后，封中路三格一回合。', sigil('gate','centre',3),beacon),
  card('a-pawn-shield', '步卒护符', '兵线', '保护己方 2 兵，持续 1 回合。', ward('shield',['p'], 2)),
  card('a-knight-shield', '双兵种合击', '骑兵', '用两种棋子吃子后，召两回合幻影马。', summon('n',1,2),combo(2)),
  card('a-bishop-shield', '斜卫回响', '双象', '失象后，把它召回两回合。', revive('b',1,2),answer('b')),
  card('a-rook-shield', '车盾', '车阵', '保护己方 1 车，持续 1 回合。', ward('shield',['r'])),
  card('a-queen-shield', '夺旗披风', '守势', '走到亮格后，护一枚车或后一回合。', ward('shield',['r','q']),beacon),
  card('a-pair-pawns-shield', '行军补给', '兵线', '每走两步补一兵，共两次。', summon('p'),pulse(2)),
  card('a-pawn-revive', '战地急救', '续战', '复活 1 个阵亡的兵。', revive('p')),
  card('a-knight-revive', '骑魂反击', '骑兵', '失马后，把它召回两回合。', revive('n',1,2),answer('n')),
  card('a-bishop-revive', '兵的赏金', '双象', '吃一兵后，召两回合幻影象。', summon('b',1,2),hunt(1,'p')),
  card('a-pawn-recruit', '储粮符', '兵线', '走 2 步后，补充 2 个兵。', summon('p', 2), 2),
  card('a-minor-screen', '中央庇护', '守势', '中路 2 格内的己方棋子免吃 1 回合。', sigil('sanctuary','centre',2)),
  card('a-minor-hindrance', '缴械符', '守势', '对方 1 枚马或象可以走，1 回合内不能吃子。', ward('curse',['n','b'])),
  card('a-jade-gate', '玉石界门', '兵线', '封住中路 2 个落点，持续 1 回合。', sigil('gate','centre',2)),
  card('a-shadow-gate', '战功锁翼', '骑兵', '吃两子后，封翼侧四格一回合。', sigil('gate','flank',4),hunt(2)),
  card('a-front-knight', '幻影斥候', '骑兵', '召唤 1 匹幻影马，下回合消散。', summon('n', 1, 1)),
  card('a-rear-bishop', '霜印诱饵', '双象', '诱饵兵留三回合，吃它冻结一回合。', bait('p',3,'freeze',1)),

  card('g-dual-knight-freeze', '霜刃赏金', '骑兵', '吃一子后，冻三枚敌方马或象一回合。', ward('freeze',['n','b'],3),hunt(1)),
  card('g-dual-bishop-freeze', '战车连招', '车阵', '用两种棋子吃子后，召三回合幻影车。', summon('r',1,3),combo(2)),
  card('g-dual-heavy-freeze', '封锁指挥', '车阵', '冻住对方 2 枚后或车，持续 1 回合。', ward('freeze',['q','r'],2)),
  card('g-frost-lasts', '霜骑诱饵', '骑兵', '诱饵马留两回合，吃它冻结两回合。', bait('n',2,'freeze',2)),
  card('g-rook-stasis', '前线缴械', '车阵', '走到亮格后，缴械三枚敌方车或后一回合。', ward('curse',['r','q'],3),beacon),
  card('g-knight-guards', '双马铠甲', '骑兵', '保护己方 2 马，持续 2 回合。', ward('shield',['n'],2,2)),
  card('g-bishop-guards', '失象圣所', '双象', '失象后，庇护后排三格两回合。', sigil('sanctuary','home',3,2),answer('b')),
  card('g-heavy-guards', '重甲列阵', '车阵', '保护己方 2 枚车或后，持续 1 回合。', ward('shield',['r','q'],2)),
  card('g-long-queen-guard', '双充界门', '守势', '每走两步封两格两回合，共两次。', sigil('gate','home',2,2),pulse(2)),
  card('g-recruit-knight', '战利骑兵', '骑兵', '吃一子后，召唤一匹马。', summon('n'),hunt(1)),
  card('g-recruit-bishop', '占领白塔', '双象', '走到亮格后，召唤一头象。', summon('b'),beacon),
  card('g-rook-revive', '战车残响', '车阵', '复活阵亡的车，作为 3 回合幻影。', revive('r',1,3)),
  card('g-two-knights', '双骑归营', '骑兵', '复活 2 匹阵亡的马，作为 2 回合幻影。', revive('n',2,2)),
  card('g-two-bishops', '车盾充能', '车阵', '每走两步给车两回合护盾，共两次。', ward('shield',['r'],1,2),pulse(2)),
  card('g-pawn-knight', '占领战车', '车阵', '走到亮格后，召三回合幻影车。', summon('r',1,3),beacon),
  card('g-pawn-bishop', '镜中王后', '守势', '召唤 1 名幻影后，下回合消散。', summon('q',1,1)),
  card('g-promote-knight', '连击封翼', '骑兵', '用两种棋子吃子后，封翼侧六格一回合。', sigil('gate','flank',6),combo(2)),
  card('g-promote-bishop', '双轮界门', '兵线', '封住中路 3 个落点，持续 2 回合。', sigil('gate','centre',3,2)),
  card('g-disarm-rook', '长缄默', '车阵', '对方 1 枚车或后在 3 回合内不能吃子。', ward('curse',['r','q'],1,3)),
  card('g-recover-two-pawns', '四手铸车', '续战', '走 4 步后，召唤 1 辆车。', summon('r'), 4),
  card('g-pawn-guard', '失兵反阵', '兵线', '失兵后，庇护中路五格一回合。', sigil('sanctuary','centre',5),answer('p')),

  card('x-queen-crown', '王冠契约', '兵线', '献祭己方 1 马，把 1 兵升成后。', { kind: 'contract', sacrifice: 'n', from: 'p', to: 'q' }),
  card('x-knight-crown', '御座旗点', '守势', '走到亮格后，召三回合幻影后。', summon('q',1,3),beacon),
  card('x-bishop-crown', '战功归魂', '双象', '吃一子后，复活两头阵亡的象。', revive('b',2),hunt(1)),
  card('x-rook-crown', '诱敌战车', '车阵', '诱饵车留三回合，吃它冻结两回合。', bait('r',3,'freeze',2)),
  card('x-double-rook', '双车归阵', '车阵', '两车阵亡后同时复活，作为 3 回合幻影。', revive('r',2,3)),
  card('x-queen-revive', '亡后旗点', '续战', '走到亮格后，复活四回合幻影后。', revive('q',1,4),beacon),
  card('x-double-rook-frost', '双充翼门', '车阵', '每走两步封四格两回合，共两次。', sigil('gate','flank',4,2),pulse(2)),
  card('x-command-frost', '寒冬停战', '守势', '冻住对方 2 枚后或车，持续 2 回合。', ward('freeze',['q','r'],2,2)),
  card('x-minor-frost', '极寒连击', '骑兵', '用两种棋子吃子后，冻三枚敌方马或象两回合。', ward('freeze',['n','b'],3,2),combo(2)),
  card('x-bishop-frost', '双骑重生', '骑兵', '同时复活 2 匹阵亡的马。', revive('n',2)),
  card('x-board-frost', '中央封印', '兵线', '封住中路 4 个落点，持续 3 回合。', sigil('gate','centre',4,3)),
  card('x-command-guard', '王庭充能', '守势', '每走两步护两枚重子两回合，共两次。', ward('shield',['q','r'],2,2),pulse(2)),
  card('x-minor-guard', '幻光军团', '骑兵', '保护己方 3 枚马或象，持续 2 回合。', ward('shield',['n','b'],3,2)),
  card('x-rook-guard', '失车反阵', '车阵', '失车后，庇护后场五格两回合。', sigil('sanctuary','home',5,2),answer('r')),
  card('x-mixed-guard', '双充圣域', '兵线', '每走两步庇护中路三格两回合，共两次。', sigil('sanctuary','centre',3,2),pulse(2)),
  card('x-seal-queen', '王权缄默', '守势', '对方 2 枚后或车在 3 回合内不能吃子。', ward('curse',['q','r'],2,3)),
  card('x-queen-to-bishop', '孵化王卵', '续战', '走 4 步后，召唤 1 名后。', summon('q'),4),
  card('x-queen-to-knight', '旗点缴械', '双象', '走到亮格后，缴械三枚敌方大子两回合。', ward('curse',['q','r','b','n'],3,2),beacon),
  card('x-double-knight-recruit', '猎场骑兵', '骑兵', '吃两子后，召唤两匹马。', summon('n',2),hunt(2)),
  card('x-double-bishop-recruit', '合击双塔', '双象', '用两种棋子吃子后，召唤两头象。', summon('b',2),combo(2)),
  card('x-promotion-rook', '钢铁重生', '车阵', '永久复活 1 辆阵亡的车。', revive('r')),
]

export const CARD = new Map(CARDS.map((entry) => [entry.id, entry]))

function match(entry: Card, profile: Profile): { score: number; reason: string } | null {
  const { reward } = entry
  if (!planAvailable(entry.plan, profile)) return null
  const planReason = planHint(entry.plan, profile)
  const rebound = reward.kind === 'revive' && entry.plan.kind === 'answer' &&
    entry.plan.victim === reward.piece && profile.count(reward.piece) > 0
  if (reward.kind === 'revive' && !rebound && profile.lost(reward.piece) < reward.amount) return null
  if (reward.kind === 'contract' && (!profile.count(reward.sacrifice) || !profile.count(reward.from))) return null
  const grave = Object.keys(VALUE).flatMap((value) => {
    const piece = value as Material
    return Array.from({ length: profile.lost(piece) }, () => piece)
  })
  const result = profile.board.isCheck() ? undefined : applyReward(profile.board.fen(), profile.player, grave, reward)
  if (!result && !profile.board.isCheck() && !rebound) return null
  if (planReason) return { score: 10, reason: planReason }
  switch (reward.kind) {
    case 'bait': return { score: 10, reason: '吃诱饵会触发反制' }
    case 'freeze':
    case 'curse':
      return { score: 8, reason: `影响对方${reward.pieces.map((p) => PIECE_NAMES[p]).join('、')}` }
    case 'shield':
      return { score: 8, reason: `针对己方${reward.pieces.filter((p) => profile.count(p)).map((p) => PIECE_NAMES[p]).join('、')}` }
    case 'revive':
      return { score: 15, reason: `已有 ${profile.lost(reward.piece)} 枚${PIECE_NAMES[reward.piece]}阵亡` }
    case 'recruit':
      return { score: 7 + Math.max(0, Math.min(profile.deficit, 7)), reason: '可以补充棋子' }
    case 'gate':
      return { score: 8 + profile.openFiles, reason: '限制对方落点' }
    case 'sanctuary':
      return { score: 9, reason: '保护现有站位' }
    case 'contract':
      return { score: 12, reason: '己方还有契约所需棋子' }
  }
}

export function rewardFamily(reward: Reward) {
  if (reward.kind === 'bait') return 'bait'
  if ('echoTurns' in reward && reward.echoTurns) return 'echo'
  if ('zone' in reward) return 'sigil'
  return reward.kind
}

export function rankedOffers(profile: Profile, held: ReadonlySet<string>, tier: Tier): { id: string; reason: string }[] {
  const remaining = CARDS.flatMap((entry) => {
    if (entry.tier !== tier || held.has(entry.id)) return []
    const offer = match(entry, profile)
    return offer ? [{ ...offer, id: entry.id, trait: entry.trait, kind: rewardFamily(entry.reward), plan: entry.reward.kind === 'bait' ? 'bait' as const : entry.plan.kind }] : []
  })
  const traits = new Map<Trait, number>()
  const effects = new Map<string, number>()
  const plans = new Map<Plan['kind'] | 'bait', number>()
  const ranking = (entry: (typeof remaining)[number]) =>
    entry.score + profile.weight(entry.trait) - 9 * (traits.get(entry.trait) ?? 0) - 12 * (effects.get(entry.kind) ?? 0) - 14 * (plans.get(entry.plan) ?? 0)
  const out: { id: string; reason: string }[] = []
  while (remaining.length && out.length < 6) {
    remaining.sort((a, b) => ranking(b) - ranking(a) || a.id.localeCompare(b.id))
    const different = out.length < 3 ? remaining.findIndex((entry) => !effects.has(entry.kind) && !plans.has(entry.plan)) : -1
    const newPlan = out.length < 3 && different < 0 ? remaining.findIndex((entry) => !plans.has(entry.plan)) : -1
    const [choice] = remaining.splice(Math.max(0, different, newPlan), 1)
    traits.set(choice.trait, (traits.get(choice.trait) ?? 0) + 1)
    effects.set(choice.kind, (effects.get(choice.kind) ?? 0) + 1)
    plans.set(choice.plan, (plans.get(choice.plan) ?? 0) + 1)
    out.push({ id: choice.id, reason: choice.reason })
  }
  return out
}

export function hasReserves(entry: Card, profile: Profile) {
  return entry.reward.kind !== 'revive' || profile.lost(entry.reward.piece) >= entry.reward.amount
}
