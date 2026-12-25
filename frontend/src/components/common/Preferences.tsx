import {
  Languages,
  Sun,
  Moon,
  Monitor,
  ChevronDown,
  Accessibility,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePreferences } from '../../store/preferences'
import { DropdownMenu, Tooltip, Modal } from '../ui/Overlays'
import { Switch, Button } from '../ui/Controls'
import { useState } from 'react'

export function ThemeSwitcher() {
  const { theme, update } = usePreferences()
  const { t } = useTranslation()
  return (
    <div className="segmented" role="group" aria-label={t('theme')}>
      {(
        [
          ['light', Sun],
          ['dark', Moon],
          ['system', Monitor],
        ] as const
      ).map(([name, Icon]) => (
        <Tooltip text={t(name)} key={name}>
          <button
            type="button"
            aria-label={t(name)}
            aria-pressed={theme === name}
            onClick={() => update({ theme: name })}
          >
            <Icon />
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
export function LanguageSwitcher() {
  const { language, update } = usePreferences()
  const { t } = useTranslation()
  return (
    <DropdownMenu
      label={(language === 'en' ? 'English' : 'தமிழ்') + ' · ' + t('language')}
      trigger={
        <>
          <Languages />
          <span lang={language}>{language === 'en' ? 'English' : 'தமிழ்'}</span>
          <ChevronDown />
        </>
      }
      items={[
        { label: 'English', action: () => update({ language: 'en' }) },
        { label: 'தமிழ்', action: () => update({ language: 'ta' }) },
      ]}
    />
  )
}
export function TextSize() {
  const { size, update } = usePreferences()
  const { t } = useTranslation()
  return (
    <div className="sizes" role="group" aria-label={t('textSize')}>
      {([90, 100, 115] as const).map((n, i) => (
        <button
          type="button"
          key={n}
          aria-label={
            ['A−', 'A', 'A+'][i] +
            ' · ' +
            t(['smaller', 'defaultSize', 'larger'][i])
          }
          aria-pressed={size === n}
          onClick={() => update({ size: n })}
        >
          {['A−', 'A', 'A+'][i]}
        </button>
      ))}
    </div>
  )
}
export function Preferences() {
  const { reduced, update } = usePreferences()
  const { t } = useTranslation()
  const [open, set] = useState(false)
  return (
    <>
      <Button tone="outline" onClick={() => set(true)}>
        <Accessibility />
        {t('prefs')}
      </Button>
      <Modal title={t('prefs')} open={open} onClose={() => set(false)}>
        <div className="row justify-between">
          {t('textSize')}
          <TextSize />
        </div>
        <div className="row justify-between">
          {t('theme')}
          <ThemeSwitcher />
        </div>
        <div>
          <Switch
            checked={reduced}
            label={t('motion')}
            onChange={(e) => update({ reduced: e.target.checked })}
          />
          <small>{t('motionHelp')}</small>
        </div>
        <div className="row justify-end">
          <Button
            tone="outline"
            onClick={() =>
              update({ size: 100, theme: 'light', reduced: false })
            }
          >
            {t('resetPrefs')}
          </Button>
          <Button onClick={() => set(false)}>{t('close')}</Button>
        </div>
      </Modal>
    </>
  )
}
