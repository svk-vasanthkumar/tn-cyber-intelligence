import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export interface SectionTabLink {
  to: string
  labelKey: string
  exact?: boolean
}

export function SectionTabs({ items }: { items: SectionTabLink[] }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  return (
    <nav className="sec-tabs" aria-label={t('workflow.sectionNav')}>
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.to
          : pathname === item.to || pathname.startsWith(item.to + '/')
        return (
          <NavLink
            key={item.to}
            to={item.to}
            className={'sec-tab' + (active ? ' is-active' : '')}
            aria-current={active ? 'page' : undefined}
          >
            {t(item.labelKey)}
          </NavLink>
        )
      })}
    </nav>
  )
}
