import {
  ClipboardList,
  Fingerprint,
  FolderSearch,
  ClipboardCheck,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card, StatCard, Alert, ErrorState } from '../components/ui/Display'
import { Button, Switch } from '../components/ui/Controls'
import { PageHeader } from '../components/ui/Navigation'
import {
  LanguageSwitcher,
  TextSize,
  ThemeSwitcher,
} from '../components/common/Preferences'
import { moduleById, modules, type Module } from '../config/navigation'
import { usePreferences } from '../store/preferences'

import { services } from '../services'
import { useMockQuery } from '../hooks/useMockQuery'
import { PrototypeData } from '../features/PrototypeData'
import { useAuth } from '../store/auth'
import { usePermission } from '../hooks/usePermission'
import { allows } from '../services/mock/permissions'

export function Dashboard() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const { data, error } = useMockQuery(services.dashboard.summary)
  const quick = [
    'newComplaint',
    'bulkImport',
    'newInvestigation',
    'reviews',
    'complaints',
    'investigations',
  ]
    .map(moduleById)
    .filter((item) => officer && allows(officer.role, item.permission))
  const cards = [
    {
      id: 'complaints',
      number: data?.totalComplaints ?? '—',
      icon: ClipboardList,
    },
    {
      id: 'indicators',
      number: data?.totalIndicators ?? '—',
      icon: Fingerprint,
    },
    {
      id: 'investigations',
      number: data?.totalInvestigations ?? '—',
      icon: FolderSearch,
    },
    {
      id: 'reviews',
      number: data?.pendingReviews ?? '—',
      icon: ClipboardCheck,
    },
  ]
  return (
    <>
      <PageHeader
        title={t('shell.dashboard')}
        description={
          officer
            ? t('auth.welcome', {
                name: officer.name,
                role: t('auth.roles.' + officer.role),
              })
            : undefined
        }
      />
      <Alert>{t('shell.dashboardNotice')}</Alert>
      {error && <Alert tone="error">{t('mock.errors.unavailable')}</Alert>}
      <section aria-labelledby="illustrative">
        <h2 id="illustrative">{t('shell.illustrative')}</h2>
        <div className="shell-stats">
          {cards
            .filter(
              (card) =>
                card.id !== 'reviews' ||
                (officer && allows(officer.role, 'review')),
            )
            .map((card) => (
              <StatCard
                key={card.id}
                label={t('shell.' + card.id)}
                value={card.number}
                icon={card.icon}
              />
            ))}
        </div>
      </section>
      <div className="shell-dashboard-grid">
        <Card className="shell-panel">
          <h2>{t('shell.recent')}</h2>
          <ul className="shell-activity">
            {data?.recentActivity
              .filter(
                (event) =>
                  event.resourceType !== 'review' ||
                  (officer && allows(officer.role, 'review')),
              )
              .map((event) => (
                <li key={event.id}>
                  <span>
                    {t('mock.activity.' + event.resourceType, {
                      defaultValue: t('mock.activity.other'),
                    })}
                  </span>
                  {' · '}
                  <bdi>{event.resourceId}</bdi>
                </li>
              ))}
          </ul>
        </Card>
        <Card className="shell-panel">
          <h2>{t('shell.quick')}</h2>
          <ul className="shell-activity">
            {quick.map(({ id, path }) => (
              <li key={id}>
                <Link to={path}>{t('shell.' + id)}</Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card className="shell-panel">
        <h2>{t('shell.systemInfo')}</h2>
        <dl className="shell-system">
          <div>
            <dt>{t('shell.dataSource')}</dt>
            <dd>{t('shell.localSamples')}</dd>
          </div>
          <div>
            <dt>{t('shell.integration')}</dt>
            <dd>{t('shell.offlinePreview')}</dd>
          </div>
        </dl>
        {officer && allows(officer.role, 'administer') && (
          <Link to="/admin/system">{t('shell.systemStatus')}</Link>
        )}
      </Card>
    </>
  )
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
          {module.id === 'help' && (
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
  const administer = usePermission('administer')
  const expire = useAuth((state) => state.expire)
  return (
    <>
      <PageHeader
        title={t('shell.settings')}
        description={t('shell.settingsDescription')}
      />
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
        <h2>{t('auth.session')}</h2>
        <p>{t('auth.expireHint')}</p>
        <div>
          <Button tone="outline" onClick={expire}>
            {t('auth.expireNow')}
          </Button>
        </div>
      </Card>
      {administer && <PrototypeData />}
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
