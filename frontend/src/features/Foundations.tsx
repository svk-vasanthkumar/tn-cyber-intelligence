import { useTranslation } from 'react-i18next'
import { Copy, Check } from 'lucide-react'
import { useState } from 'react'
import { tokenValue } from '../utils/tokens'
import { Section } from '../components/common/Section'
import { usePreferences } from '../store/preferences'
import { useSyncExternalStore } from 'react'
const media = matchMedia('(prefers-color-scheme: dark)')
function subscribe(fn: () => void) {
  media.addEventListener('change', fn)
  return () => media.removeEventListener('change', fn)
}
const colors = [
  'primary',
  'maroon',
  'gold',
  'page',
  'surface',
  'ink',
  'secondary',
  'border',
]
export function Foundations({ notify }: { notify: (s: string) => void }) {
  const { t } = useTranslation()
  const { theme, language } = usePreferences()
  const dark = useSyncExternalStore(subscribe, () => media.matches)
  const mode = theme === 'system' ? (dark ? 'dark' : 'light') : theme
  const [copied, setCopied] = useState('')
  function swatch(key: string) {
    const hex = tokenValue(mode, key)
    async function copy() {
      try {
        await navigator.clipboard.writeText(hex)
        notify(t('copied', { value: hex }))
        setCopied(key)
        setTimeout(() => setCopied(''), 1600)
      } catch {
        notify(t('copyFail') + ' · ' + hex)
      }
    }
    return (
      <button
        className="swatch"
        type="button"
        key={key}
        onClick={copy}
        aria-label={t('copy', { name: t(key) + ' ' + hex })}
      >
        <span
          className="paint"
          style={{ backgroundColor: 'var(--' + key + ')' }}
        />
        <span className="swatch-label">
          <span>
            <strong>{t(key)}</strong>
            <code>{hex}</code>
          </span>
          {copied === key ? <Check /> : <Copy />}
        </span>
      </button>
    )
  }
  return (
    <>
      <Section
        id="palette"
        aside={<small className="hint">{t('copyHint')}</small>}
      >
        <div
          className="swatches brand-colours"
          role="group"
          aria-label={t('brandColors')}
        >
          {colors.slice(0, 3).map(swatch)}
        </div>
        <div
          className="swatches neutral-colours"
          role="group"
          aria-label={t('neutrals')}
        >
          {colors.slice(3).map(swatch)}
        </div>
      </Section>
      <Section
        id="typography"
        aside={
          <small className="type-note">
            Noto Sans <span>·</span> Noto Sans Tamil
          </small>
        }
      >
        <div className="scale">
          {[
            ['appTitle', 28, 700],
            ['pageTitle', 24, 700],
            ['sectionTitle', 20, 600],
            ['subheading', 18, 600],
            ['body', 16, 400],
            ['tableText', 14, 500],
            ['support', 12, 400],
          ].map(([name, size, weight]) => (
            <div key={name}>
              <span>{t(String(name))}</span>
              <div
                lang={language}
                style={{
                  fontSize: Number(size) / 16 + 'rem',
                  fontWeight: Number(weight),
                }}
              >
                {t(name === 'appTitle' ? 'brand' : 'sample')}
              </div>
              <code>
                {size}px / {weight}
              </code>
            </div>
          ))}
        </div>
      </Section>
    </>
  )
}
