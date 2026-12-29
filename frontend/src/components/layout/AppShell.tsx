import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation, useMatches } from 'react-router-dom'
import { AppHeader } from './AppHeader'
import { AppSidebar, SidebarNavigation } from './AppSidebar'
import { NotificationPanel } from './NotificationPanel'
import { useNotifications } from '../../hooks/useNotifications'
import { Drawer } from '../ui/Overlays'
import { Breadcrumb } from '../ui/Navigation'
import { modules, moduleById, type Module } from '../../config/navigation'
import { usePreferences } from '../../store/preferences'
import { dataSource } from '../../services'
import '../../styles/shell.css'

export type RouteInfo = { label: string; module?: Module }

export function AppBreadcrumbs() {
  const { t } = useTranslation()
  const matches = useMatches()
  const items: { label: string; href?: string }[] = [
    { label: t('home'), href: '/dashboard' },
  ]
  for (const match of matches) {
    const info = match.handle as RouteInfo | undefined
    if (!info) continue
    if (info.module && info.module.group !== 'overview') {
      const first = modules.find((item) => item.group === info.module?.group)
      items.push({
        label: t('shell.' + info.module.group),
        href:
          first?.path === match.pathname || info.module.parentId === first?.id
            ? undefined
            : first?.path,
      })
      if (info.module.parentId) {
        const parent = moduleById(info.module.parentId)
        items.push({ label: t('shell.' + parent.id), href: parent.path })
      }
    }
    items.push({ label: t(info.label), href: match.pathname })
  }
  items[items.length - 1].href = undefined
  return <Breadcrumb items={items} />
}

export function MobileNavigation({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  useEffect(() => {
    if (!open) return
    const media = matchMedia('(max-width: 900px)')
    const closeOnDesktop = () => {
      if (!media.matches) onClose()
    }
    media.addEventListener('change', closeOnDesktop)
    return () => media.removeEventListener('change', closeOnDesktop)
  }, [open, onClose])
  return (
    <Drawer title={t('shell.nav')} open={open} onClose={onClose}>
      <SidebarNavigation onNavigate={onClose} />
    </Drawer>
  )
}

export function AppFooter() {
  const { t } = useTranslation()
  return (
    <footer className="shell-footer">
      <div className="frame">
        <small>
          {dataSource === 'api' ? (
            <>
              {t('brand')} · {t('apiAuth.modeBadge')} ·{' '}
              {t('apiAuth.operationalFooter')}
            </>
          ) : (
            <>
              {t('brand')} · {t('shell.prototype')} ·{' '}
              {t('shell.version', { version: '0.0.0' })} ·{' '}
              {t('shell.environment')}
            </>
          )}
        </small>
        <nav aria-label={t('shell.help')} className="row">
          <Link to="/help">{t('shell.help')}</Link>
          <Link to="/settings#accessibility">{t('prefs')}</Link>
        </nav>
      </div>
    </footer>
  )
}

export function MainContent({
  notifications,
}: {
  notifications: ReturnType<typeof useNotifications>
}) {
  const { pathname, hash } = useLocation()
  const matches = useMatches()
  const { t } = useTranslation()
  const label =
    (matches.at(-1)?.handle as RouteInfo | undefined)?.label ??
    'shell.dashboard'
  const title = t(label)
  const previousPath = useRef(pathname)
  useEffect(() => {
    document.title = title + ' | TN Cyber Intelligence'
  }, [title])
  useEffect(() => {
    if (previousPath.current === pathname && !hash) return
    previousPath.current = pathname
    if (hash === '#main') return
    const frame = requestAnimationFrame(() => {
      if (!hash) window.scrollTo(0, 0)
      const target =
        (hash && document.getElementById(hash.slice(1))) ||
        document.getElementById('main')
      target?.focus({ preventScroll: !hash })
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash])
  return (
    <main id="main" tabIndex={-1} className="shell-main stack">
      <AppBreadcrumbs />
      <div role="status" className="sr-only">
        {title}
      </div>
      <Outlet context={notifications} />
    </main>
  )
}

export function AppShell() {
  const { sidebarCollapsed, update } = usePreferences()
  const location = useLocation()
  const [panel, setPanel] = useState<{
    type: 'navigation' | 'notifications'
    location: string
  } | null>(null)
  const visible = panel?.location === location.key ? panel.type : null
  const notifications = useNotifications()
  const close = () => setPanel(null)
  return (
    <div className="app-shell">
      <AppHeader
        collapsed={sidebarCollapsed}
        mobileOpen={visible === 'navigation'}
        notificationsOpen={visible === 'notifications'}
        unread={notifications.unread}
        onToggle={() => update({ sidebarCollapsed: !sidebarCollapsed })}
        onMobile={() =>
          setPanel({ type: 'navigation', location: location.key })
        }
        onNotifications={() =>
          setPanel({ type: 'notifications', location: location.key })
        }
      />
      <div className="frame shell-body" data-collapsed={sidebarCollapsed}>
        <AppSidebar collapsed={sidebarCollapsed} />
        <MainContent notifications={notifications} />
      </div>
      <AppFooter />
      <MobileNavigation open={visible === 'navigation'} onClose={close} />
      <NotificationPanel
        open={visible === 'notifications'}
        onClose={close}
        state={notifications}
      />
    </div>
  )
}
