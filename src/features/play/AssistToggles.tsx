import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { useSettings, type AssistSettings } from '../../settings'
import { Toggle } from '../../ui/kit'

const KEYS: (keyof AssistSettings)[] = ['eval', 'threats', 'suggest', 'feedback', 'engine']

/** Live assists and, in standard bot games, the option for the next game's rules. */
export function AssistToggles({ hide = [], hex = false }: { hide?: (keyof AssistSettings)[]; hex?: boolean }) {
  const { t } = useTranslation()
  const assist = useSettings((s) => s.assist)
  const hexMode = useSettings((s) => s.hexMode)
  const set = useSettings((s) => s.set)
  return (
    <div className="divide-y divide-line">
      {KEYS.filter((k) => !hide.includes(k)).map((k) => (
        <Fragment key={k}>
          <Toggle checked={assist[k]} onChange={(v) => set({ assist: { ...assist, [k]: v } })}
            label={t(`play.assistOpt.${k}`)} hint={t(`play.assistHint.${k}`)} />
          {k === 'eval' && hex && <Toggle checked={hexMode} onChange={(value) => set({ hexMode: value })}
            label={t('play.hexMode')} hint={t('play.hexModeHint')} />}
        </Fragment>
      ))}
    </div>
  )
}
