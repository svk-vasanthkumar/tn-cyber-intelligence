import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { groups, modules } from '../../config/navigation'
import { useAuth } from '../../store/auth'
import { allows } from '../../services/mock/permissions'
import { Tooltip } from '../ui/Overlays'

export function SidebarNavigation({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const visible = officer
    ? modules.filter((item) => allows(officer.role, item.permission))
    : []
  return (
    <nav aria-label={t('shell.nav')} className="shell-nav">
      {groups
        .filter((group) => visible.some((item) => item.group === group))
        .map((group) => (
          <div className="shell-nav-group" key={group}>
            <h2 className={collapsed ? 'sr-only' : undefined}>
              {t('shell.' + group)}
            </h2>
            {visible
              .filter((item) => item.group === group)
              .map(({ id, icon: Icon, path }) => {
                const label = t('shell.' + id)
                const link = (
                  <NavLink
                    end
                    to={path}
                    aria-label={collapsed ? label : undefined}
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
        ))}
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
