import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card, Alert, ErrorState } from '../components/ui/Display'
import { Button, Switch } from '../components/ui/Controls'
import { PageHeader } from '../components/ui/Navigation'
import {
  LanguageSwitcher,
  TextSize,
  ThemeSwitcher,
} from '../components/common/Preferences'
import { modules, type Module } from '../config/navigation'
import { usePreferences } from '../store/preferences'
import { PrototypeData } from '../features/PrototypeData'
import { useAuth } from '../store/auth'
import { usePermission } from '../hooks/usePermission'
import { allows } from '../services/mock/permissions'
import { dataSource } from '../services'
import { DashboardPage } from '../features/dashboard/DashboardPage'

export function Dashboard() {
  return <DashboardPage />
}

export function ModulePlaceholder({ module }: { module: Module }) {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const related = modules.filter(
    (item) =>
      item.group === module.group &&
      item.id !== module.id &&
      officer &&
      allows(officer.role, item.permission),
  )
  return (
    <>
      <PageHeader
        title={t('shell.' + module.id)}
        description={t('shell.' + module.id + 'Description')}
      />
      <Card className="shell-panel">
        <Alert>
          {t('shell.planned')} · {t('shell.later')}
        </Alert>
        <h2>{t('shell.intended')}</h2>
        <p>{t('shell.' + module.id + 'Description')}</p>
      </Card>
      <Card className="shell-panel">
        <h2>{t('shell.related')}</h2>
        <ul className="shell-activity">
          {related.map((item) => (
            <li key={item.id}>
              <Link to={item.path}>{t('shell.' + item.id)}</Link>
            </li>
          ))}
          {dataSource !== 'api' && module.id === 'help' && (
            <li>
              <Link to="/design-system">{t('shell.helpDesign')}</Link>
            </li>
          )}
          <li>
            <Link to="/dashboard">{t('shell.returnDashboard')}</Link>
          </li>
        </ul>
      </Card>
    </>
  )
}

export function SettingsPage() {
  const { t } = useTranslation()
  const { reduced, sidebarCollapsed, update } = usePreferences()
  const officer = useAuth((state) => state.officer)
  const administer = usePermission('administer')
  const expire = useAuth((state) => state.expire)
  return (
    <>
      <PageHeader
        title={t('shell.settings')}
        description={t('shell.settingsDescription')}
      />
      {officer && (
        <Card className="shell-panel stack">
          <h2>{t('admin.settings.accountTitle')}</h2>
          <dl className="conn-kv">
            {officer.name !== officer.username && (
              <div>
                <dt>{t('admin.officers.displayName')}</dt>
                <dd>{officer.name}</dd>
              </div>
            )}
            <div>
              <dt>{t('admin.officers.username')}</dt>
              <dd className="conn-mono">{officer.username}</dd>
            </div>
            {officer.id !== officer.username && (
              <div>
                <dt>{t('admin.officers.officerId')}</dt>
                <dd className="conn-mono">{officer.id}</dd>
              </div>
            )}
            <div>
              <dt>{t('admin.officers.role')}</dt>
              <dd>{t('auth.roles.' + officer.role)}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.status')}</dt>
              <dd>
                {t(
                  officer.active
                    ? 'admin.officers.active'
                    : 'admin.officers.inactive',
                )}
              </dd>
            </div>
          </dl>
          <Alert tone="info">{t('admin.settings.readOnlyAccountNote')}</Alert>
        </Card>
      )}
      <Card className="shell-panel">
        <div className="shell-setting">
          <h2>{t('theme')}</h2>
          <ThemeSwitcher />
        </div>
        <div className="shell-setting">
          <h2>{t('language')}</h2>
          <LanguageSwitcher />
        </div>
        <div className="shell-setting">
          <Switch
            checked={sidebarCollapsed}
            label={t('shell.collapse')}
            onChange={(event) =>
              update({ sidebarCollapsed: event.target.checked })
            }
          />
        </div>
      </Card>
      <section
        id="accessibility"
        tabIndex={-1}
        aria-labelledby="settings-accessibility"
      >
        <Card className="shell-panel">
          <h2 id="settings-accessibility">{t('prefs')}</h2>
          <div className="shell-setting">
            <span>{t('textSize')}</span>
            <TextSize />
          </div>
          <Switch
            checked={reduced}
            label={t('motion')}
            onChange={(event) => update({ reduced: event.target.checked })}
          />
        </Card>
      </section>
      <Card className="shell-panel">
        <h2>{t(dataSource === 'api' ? 'apiAuth.sessionHeading' : 'auth.session')}</h2>
        <p>{t(dataSource === 'api' ? 'apiAuth.memoryOnlyNote' : 'auth.expireHint')}</p>
        {dataSource !== 'api' && (
          <div>
            <Button tone="outline" onClick={expire}>
              {t('auth.expireNow')}
            </Button>
          </div>
        )}
      </Card>
      {dataSource !== 'api' && administer && <PrototypeData />}
    </>
  )
}

function RouteError({
  denied = false,
  module,
}: {
  denied?: boolean
  module?: Module
}) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const officer = useAuth((state) => state.officer)
  const title = t(denied ? 'auth.accessDenied' : 'shell.notFound')
  return (
    <>
      <PageHeader title={title} />
      <Card className="shell-panel">
        <ErrorState
          title={denied ? t('shell.environment') : '404'}
          denied={denied}
        >
          <p>{t(denied ? 'auth.deniedBody' : 'shell.notFoundBody')}</p>
          {denied && officer && (
            <p>
              {t('auth.currentRole', { role: t('auth.roles.' + officer.role) })}
            </p>
          )}
          {denied && module && (
            <p>{t('auth.requested', { module: t('shell.' + module.id) })}</p>
          )}
          <div className="row">
            <Link className="btn primary" to="/dashboard">
              {t('shell.returnDashboard')}
            </Link>
            {denied && (
              <Link className="btn outline" to="/help">
                {t('shell.help')}
              </Link>
            )}
            {!denied && location.key !== 'default' && (
              <Button tone="outline" onClick={() => navigate(-1)}>
                {t('shell.back')}
              </Button>
            )}
          </div>
        </ErrorState>
      </Card>
    </>
  )
}

export function AccessDeniedPage({ module }: { module?: Module }) {
  return <RouteError denied module={module} />
}
export function NotFoundPage() {
  return <RouteError />
}
