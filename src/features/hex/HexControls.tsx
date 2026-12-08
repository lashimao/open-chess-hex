import { useEffect, useRef, useState } from 'react'
import { ArrowClockwise, Crosshair, Ghost, Hourglass, Lightning, Snowflake, Shield, Sparkle, Sword, Hexagon } from '@phosphor-icons/react'
import { Sheet, toast } from '../../ui/kit'
import { CARD, CARDS, rewardFamily, TIER_NAME } from './cards'
import { canRefresh, displayedStage, HEX_ROUNDS, missionFor, stageAt, type HexRun } from './run'
import { WARD_NAME } from './boardEffects'
import { PLAN_NAME, planUses } from './plans'
import type { HexRules } from './HexRules'
import './draftCards.css'

export function HexStage({ run }: { run: HexRun }) {
  const { stage, round, label } = displayedStage(run)
  return (
    <div className="hex-stage" aria-label={`当前阶段 ${label}`}>
      <span>当前阶段</span>
      <strong>{label}</strong>
      <div className="hex-rounds">
        {Array.from({ length: HEX_ROUNDS }, (_, i) => {
          const current = i + 1 === round
          const draft = i === 2 && stage <= 3
          const shownTier = draft && round >= 3 ? run.tierPattern[stage - 1] : undefined
          return <span key={i} aria-current={current ? 'step' : undefined} data-tier={shownTier} title={draft ? '海克斯回合' : undefined}>{i + 1}</span>
        })}
      </div>
    </div>
  )
}

/** Draft selection is the only decision. The game controller applies the effects. */
export function HexControls({ rules, onChange }: { rules: HexRules; onChange: (rules: HexRules) => void }) {
  const { run } = rules
  const draft = run.draft
  const round = draft?.round
  const [open, setOpen] = useState(round !== undefined)
  const [library, setLibrary] = useState(false)
  const observed = useRef(run.timeline.length)
  const lastDraft = useRef(draft)
  if (draft) lastDraft.current = draft
  const visibleDraft = draft ?? (!open ? lastDraft.current : null)

  useEffect(() => {
    if (round !== undefined) setOpen(true)
  }, [round])

  useEffect(() => {
    const recent = run.timeline.slice(observed.current)
    observed.current = run.timeline.length
    for (const event of recent) {
      if (event.kind === 'cast' && (event.expired?.length || event.marks?.length || (event.cardId && CARD.has(event.cardId)))) toast(event.label)
    }
  }, [run.timeline])

  return (
    <>
      <button type="button" className="btn btn-ghost px-3" onClick={() => setOpen(true)}>
        {draft ? `选海克斯 · ${stageAt(draft.round).label}` : '海克斯'}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} wide={!!visibleDraft}
        title={visibleDraft ? `${stageAt(visibleDraft.round).label} · 选一个海克斯` : '海克斯'}>
        {visibleDraft ? <>
          <p className="mb-3 text-sm text-fg-2">三选一，自动触发。</p>
          <div className="hex-draft-grid">
            {visibleDraft.shown.map((id, i) => {
              const choice = CARD.get(id)
              if (!choice) return null
              const family = rewardFamily(choice.reward)
              const Glyph = choice.plan.kind === 'beacon' ? Crosshair
                : choice.plan.kind === 'pulse' ? Lightning : choice.plan.kind === 'ritual' ? Hourglass
                : family === 'echo' || family === 'bait' ? Ghost : family === 'sigil' ? Hexagon
                : family === 'freeze' ? Snowflake : family === 'shield' ? Shield : family === 'curse' ? Sword : Sparkle
              const route = family === 'bait' ? '诱饵' : PLAN_NAME[choice.plan.kind]
              return <div className="hex-draft-slot" key={i}>
                <article className="hex-draft-card" data-tier={choice.tier} data-family={family}>
                  <div className="hex-card-heading"><span className="hex-draft-type">{TIER_NAME[choice.tier]} · {route}</span><Glyph size={29} weight="duotone" aria-hidden /></div>
                  <h3>{choice.name}</h3>
                  <div>
                    <p>{choice.text}</p>
                    <p className="hex-match">{visibleDraft.reasons[id]}</p>
                  </div>
                  <button className="btn btn-primary" aria-label={`选择「${choice.name}」`} onClick={() => {
                    onChange(rules.choose(id))
                    setOpen(false)
                  }}>选择</button>
                </article>
                <button className="btn btn-ghost hex-draft-refresh" aria-label={`刷新第 ${i + 1} 张`}
                  disabled={!canRefresh(run, i)} onClick={() => onChange(rules.refresh(i))}>
                  <ArrowClockwise size={16} /> {visibleDraft.refreshed[i] ? '已刷新' : '刷新'}
                </button>
              </div>
            })}
          </div>
        </> : <>
          {run.owned.length === 0 && <p className="mb-3 text-sm text-fg-2">在 1-3、2-3、3-3 发牌，档位由开局抽签决定。</p>}
          {run.marks.length > 0 && <p className="mb-3 text-sm text-fg-2">
            {run.marks.map((mark) => `${WARD_NAME[mark.kind]} ${mark.square} · ${mark.turns} 回合`).join('　')}
          </p>}
          {run.echoes.length > 0 && <p className="mb-3 text-sm text-fg-2">
            {run.echoes.map((echo) => `幻影 ${echo.square} · ${echo.turns > 0 ? echo.turns + ' 回合' : '即将消散'}`).join('　')}
          </p>}
          <ul className="mb-3 space-y-2">
            {run.owned.map((entry) => {
              const card = CARD.get(entry.id)
              if (!card) return null
              const mission = missionFor(run, entry)
              return <li key={entry.id} className="rounded-lg border border-line p-2.5">
                <strong>{card.name}</strong><span className="ml-2 hex-tier-label" data-tier={card.tier}>{TIER_NAME[card.tier]}</span>
                <span className="ml-2 text-sm text-fg-3">{entry.spent ? '已结算' : mission.ready ? '等安全落位' : mission.text}</span>
                {planUses(card.plan) > 1 && <span className="ml-2 text-xs text-fg-3">已触发 {entry.uses ?? 0}/{planUses(card.plan)} 次</span>}
                <p className="mt-1 text-sm text-fg-2">{card.text}</p>
              </li>
            })}
          </ul>
          <button className="btn btn-ghost" aria-expanded={library} onClick={() => setLibrary(!library)}>海克斯库 · {CARDS.length} 张</button>
          {library && <ul className="mt-2 space-y-2">
            {CARDS.map((entry) => <li key={entry.id} className="text-sm">
              <b>{entry.name}</b> <span className="hex-tier-label" data-tier={entry.tier}>{TIER_NAME[entry.tier]}</span> <span className="text-fg-2">{entry.text}</span>
            </li>)}
          </ul>}
        </>}
      </Sheet>
    </>
  )
}
