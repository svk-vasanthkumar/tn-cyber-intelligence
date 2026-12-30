import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { modules, primaryModuleIds } from '../../config/navigation'
import { useAuth } from '../../store/auth'
import { allows } from '../../services/mock/permissions'
import { Tooltip } from '../ui/Overlays'

const PRIMARY_LABELS: Record<string, string> = {
  dashboard: 'navSimple.dashboard',
  complaints: 'navSimple.complaints',
  investigations: 'navSimple.investigations',
  clusters: 'navSimple.intelligence',
  evidence: 'navSimple.evidence',
  reviews: 'navSimple.reviews',
  reports: 'navSimple.reportsNotices',
  monitoring: 'navSimple.monitoring',
  officers: 'navSimple.administration',
  settings: 'navSimple.settings',
  help: 'navSimple.help',
}

function isNavActive(id: string, pathname: string): boolean {
  if (id === 'dashboard') return pathname === '/dashboard' || pathname === '/'
  if (id === 'complaints') return pathname.startsWith('/complaints')
  if (id === 'investigations') return pathname.startsWith('/investigations')
  if (id === 'clusters') return pathname.startsWith('/intelligence')
  if (id === 'evidence') return pathname.startsWith('/evidence')
  if (id === 'reviews') return pathname.startsWith('/reviews')
  if (id === 'reports') return pathname.startsWith('/reports') || pathname.startsWith('/notices')
  if (id === 'monitoring') return pathname.startsWith('/monitoring')
  if (id === 'officers') return pathname.startsWith('/admin')
  if (id === 'settings') return pathname.startsWith('/settings')
  if (id === 'help') return pathname.startsWith('/help')
  return false
}

export function SidebarNavigation({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const officer = useAuth((state) => state.officer)
  const visible = officer
    ? primaryModuleIds
        .map((id) => modules.find((item) => item.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item) && allows(officer.role, item!.permission))
    : []

  return (
    <nav aria-label={t('shell.nav')} className="shell-nav">
      <div className="shell-nav-group">
        {visible.map(({ id, icon: Icon, path }) => {
          const label = t(PRIMARY_LABELS[id] ?? 'shell.' + id)
          const active = isNavActive(id, pathname)
          const link = (
            <NavLink
              to={path}
              aria-current={active ? 'page' : undefined}
              aria-label={collapsed ? label : undefined}
              className={active ? 'active' : undefined}
              onClick={(event) => {
                if (
                  event.button === 0 &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey &&
                  !event.altKey
                )
                  onNavigate?.()
              }}
            >
              <Icon aria-hidden="true" />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          )
          return collapsed ? (
            <Tooltip key={id} text={label} side="right">
              {link}
            </Tooltip>
          ) : (
            <div key={id}>{link}</div>
          )
        })}
      </div>
    </nav>
  )
}

export function AppSidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      id="desktop-sidebar"
      className="shell-sidebar"
      data-collapsed={collapsed}
    >
      <SidebarNavigation collapsed={collapsed} />
    </aside>
  )
}
