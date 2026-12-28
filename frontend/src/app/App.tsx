import { useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { usePreferences } from '../store/preferences'
import i18n from '../i18n'
import { Routes } from '../routes'
import { runtimeConfigError } from '../config/runtime'
import { LanguageSwitcher, ThemeSwitcher } from '../components/common/Preferences'
import { Alert, Card } from '../components/ui/Display'
import '../styles/connection.css'

function ConfigErrorShell({ message }: { message: string }) {
  const { t } = useTranslation()
  return (
    <div className="conn-shell">
      <header className="conn-topbar">
        <div className="frame">
          <div className="conn-brand">
            <strong>{t('brand')}</strong>
            <small>{t('subtitle')}</small>
          </div>
          <div className="tools">
            <ThemeSwitcher />
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main id="main" className="frame conn-main">
        <Card className="shell-panel stack">
          <h1>{t('connection.configErrorTitle')}</h1>
          <Alert tone="error">{message}</Alert>
          <p>{t('connection.configErrorHint')}</p>
        </Card>
      </main>
    </div>
  )
}

export function App() {
  const { language, size, reduced, theme } = usePreferences()
  useLayoutEffect(() => {
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      root.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    apply()
    media.addEventListener('change', apply)
    root.lang = language
    root.style.fontSize = size + '%'
    root.dataset.reduced = String(reduced)
    void i18n.changeLanguage(language)
    return () => media.removeEventListener('change', apply)
  }, [language, size, reduced, theme])

  if (runtimeConfigError) {
    return <ConfigErrorShell message={runtimeConfigError.message} />
  }
  return <Routes />
}
