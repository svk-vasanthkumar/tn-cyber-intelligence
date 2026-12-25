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

export function Dashboard() {
  const { t } = useTranslation()
  const cards = [
    { id: 'complaints', number: 24, icon: ClipboardList },
    { id: 'indicators', number: 68, icon: Fingerprint },
    { id: 'investigations', number: 8, icon: FolderSearch },
    { id: 'reviews', number: 3, icon: ClipboardCheck },
  ]
  return (
    <>
      <PageHeader
        title={t('shell.dashboard')}
        description={t('shell.dashboardDescription')}
      />
      <Alert>{t('shell.dashboardNotice')}</Alert>
      <section aria-labelledby="illustrative">
        <h2 id="illustrative">{t('shell.illustrative')}</h2>
        <div className="shell-stats">
          {cards.map((card) => (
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
            {[
              ['sampleComplaint', 'complaints'],
              ['sampleCluster', 'clusters'],
              ['sampleReport', 'reports'],
            ].map(([label, id]) => (
              <li key={id}>
                <Link to={moduleById(id).path}>{t('shell.' + label)}</Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="shell-panel">
          <h2>{t('shell.quick')}</h2>
          <ul className="shell-activity">
            {['newComplaint', 'bulkImport', 'newInvestigation', 'reviews'].map(
              (id) => (
                <li key={id}>
                  <Link to={moduleById(id).path}>{t('shell.' + id)}</Link>
                </li>
              ),
            )}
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
        <Link to="/admin/system">{t('shell.systemStatus')}</Link>
      </Card>
    </>
  )
}

export function ModulePlaceholder({ module }: { module: Module }) {
  const { t } = useTranslation()
  const related = modules.filter(
    (item) => item.group === module.group && item.id !== module.id,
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
    </>
  )
}

function RouteError({ denied = false }: { denied?: boolean }) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const title = t(denied ? 'shell.accessDenied' : 'shell.notFound')
  return (
    <>
      <PageHeader title={title} />
      <Card className="shell-panel">
        <ErrorState
          title={denied ? t('shell.environment') : '404'}
          denied={denied}
        >
          <p>{t(denied ? 'shell.accessBody' : 'shell.notFoundBody')}</p>
          <div className="row">
            <Link className="btn primary" to="/dashboard">
              {t('shell.returnDashboard')}
            </Link>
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

export function AccessDeniedPage() {
  return <RouteError denied />
}
export function NotFoundPage() {
  return <RouteError />
}
