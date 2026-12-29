import {
  Bell,
  ChevronDown,
  FlaskConical,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  Preferences,
  LanguageSwitcher,
  TextSize,
  ThemeSwitcher,
} from '../common/Preferences'
import { IconButton } from '../ui/Controls'
import { DropdownMenu, Tooltip } from '../ui/Overlays'
import { useAuth } from '../../store/auth'
import { dataSource } from '../../services'
import { GovernmentIdentity } from './GovernmentIdentity'

export function SkipToContent() {
  const { t } = useTranslation()
  return <a href="#main">{t('skip')}</a>
}

export function UtilityBar() {
  const { t } = useTranslation()
  const isApi = dataSource === 'api'
  return (
    <div className="utility shell-utility">
      <div className="frame">
        <div className="demo">
          {isApi ? <ShieldCheck aria-hidden="true" /> : <FlaskConical aria-hidden="true" />}
          {t(isApi ? 'apiAuth.operationalEnv' : 'demo')}
        </div>
        <div className="tools">
          <SkipToContent />
          <TextSize />
          <ThemeSwitcher />
          <LanguageSwitcher />
          <Preferences />
        </div>
      </div>
    </div>
  )
}

export function OfficerProfileMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { officer, logout } = useAuth()
  if (!officer) return null
  return (
    <div className="shell-officer">
      <DropdownMenu
        label={officer.name}
        trigger={
          <>
            <UserRound />
            <span>{officer.name}</span>
            <ChevronDown />
          </>
        }
        items={[
          { label: t('shell.settings'), action: () => navigate('/settings') },
          { label: t('shell.help'), action: () => navigate('/help') },
          { label: t('auth.switchAccount'), action: () => logout(true) },
          { label: t('auth.signOut'), action: () => logout() },
        ]}
      />
      <small>
        {t('auth.roles.' + officer.role)} · <bdi>{officer.username}</bdi>
        {officer.id !== officer.username && (
          <>
            {' '}
            · <bdi>{officer.id}</bdi>
          </>
        )}{' '}
        · {t(dataSource === 'api' ? 'auth.activeOperational' : 'auth.active')}
      </small>
    </div>
  )
}

export function AppHeader({
  collapsed,
  mobileOpen,
  notificationsOpen,
  unread,
  onToggle,
  onMobile,
  onNotifications,
}: {
  collapsed: boolean
  mobileOpen: boolean
  notificationsOpen: boolean
  unread: number
  onToggle: () => void
  onMobile: () => void
  onNotifications: () => void
}) {
  const { t } = useTranslation()
  const sidebarLabel = t(collapsed ? 'shell.expand' : 'shell.collapse')
  return (
    <>
      <GovernmentIdentity compact utility={<UtilityBar />} />
      <div className="shell-command">
        <div className="frame">
          <div className="shell-desktop-toggle">
            <Tooltip text={sidebarLabel}>
              <IconButton
                label={sidebarLabel}
                aria-controls="desktop-sidebar"
                aria-expanded={!collapsed}
                onClick={onToggle}
              >
                {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </IconButton>
            </Tooltip>
          </div>
          <div className="shell-mobile-toggle">
            <IconButton
              label={t('shell.openNav')}
              aria-expanded={mobileOpen}
              aria-haspopup="dialog"
              onClick={onMobile}
            >
              <Menu />
            </IconButton>
          </div>
          <div className="shell-command-actions">
            {dataSource !== 'api' && (
              <Tooltip text={t('shell.notifications')}>
                <IconButton
                  label={
                    t('shell.notifications') +
                    ' · ' +
                    t('shell.unreadCount', { count: unread })
                  }
                  aria-expanded={notificationsOpen}
                  aria-haspopup="dialog"
                  onClick={onNotifications}
                >
                  <Bell />
                  {unread > 0 && (
                    <span className="shell-count" aria-hidden="true">
                      {unread}
                    </span>
                  )}
                </IconButton>
              </Tooltip>
            )}
            <OfficerProfileMenu />
          </div>
        </div>
      </div>
    </>
  )
}
