import { useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { usePreferences } from '../store/preferences'
import i18n from '../i18n'
import { Routes } from '../routes'
import { runtimeConfig, runtimeConfigError } from '../config/runtime'
import { LanguageSwitcher, ThemeSwitcher } from '../components/common/Preferences'
import { Alert, Card } from '../components/ui/Display'
import { ConnectionStatusPage } from '../features/connection/ConnectionStatusPage'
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

function ApiModeGateShell() {
  const { t } = useTranslation()
  return (
    <div className="conn-shell">
      <header className="conn-topbar">
        <div className="frame">
          <div className="conn-brand">
            <strong>{t('brand')}</strong>
            <small>{t('connection.apiShellSubtitle')}</small>
          </div>
          <div className="tools">
            <ThemeSwitcher />
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main id="main" className="frame conn-main">
        <ConnectionStatusPage />
      </main>
      <footer className="conn-footer">
        <div className="frame">
          <small>{t('connection.apiFooterNote')}</small>
        </div>
      </footer>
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
  if (runtimeConfig.dataMode === 'api') {
    return <ApiModeGateShell />
  }
  return <Routes />
}
