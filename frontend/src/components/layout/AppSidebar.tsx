import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { groups, modules } from '../../config/navigation'
import { Tooltip } from '../ui/Overlays'

export function SidebarNavigation({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('shell.nav')} className="shell-nav">
      {groups.map((group) => (
        <div className="shell-nav-group" key={group}>
          <h2 className={collapsed ? 'sr-only' : undefined}>
            {t('shell.' + group)}
          </h2>
          {modules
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
