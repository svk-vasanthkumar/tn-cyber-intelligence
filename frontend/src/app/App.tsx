import { useLayoutEffect } from 'react'
import { usePreferences } from '../store/preferences'
import i18n from '../i18n'
import { Routes } from '../routes'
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
    document.title = i18n.t('title') + ' | TN Cyber Intelligence'
    return () => media.removeEventListener('change', apply)
  }, [language, size, reduced, theme])
  return <Routes />
}
