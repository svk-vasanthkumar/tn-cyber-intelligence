import { useState } from 'react'
import { Activity } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../components/ui/Navigation'
import { useApiQuery } from '../../hooks/useApiQuery'
import { apiDashboard, apiHealth, apiInvestigations } from '../../services'
import { useAuth } from '../../store/auth'
import { CategoryBarChart } from './charts/CategoryBarChart'
import { DashboardStatCard } from './components/DashboardStatCard'
import { formatIstDateTime } from './utils/format'
import '../../styles/dashboard.css'

const shortcuts = {
  administrator: [
    ['/admin/officers/new', 'admin.officers.createTitle'],
    ['/admin/audit', 'shell.audit'],
    ['/admin/system', 'shell.systemStatus'],
  ],
  investigator: [
    ['/complaints/new', 'shell.newComplaint'],
    ['/complaints/import', 'shell.bulkImport'],
    ['/investigations/new', 'shell.newInvestigation'],
  ],
  reviewer: [['/reviews', 'shell.reviews'], ['/reports', 'shell.reports']],
  analyst: [['/intelligence/correlation', 'shell.clusters'], ['/reports', 'shell.reports']],
}

export function ConnectedDashboard() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const role = officer?.role ?? 'analyst'
  const [since, setSince] = useState('')
  const summary = useApiQuery('dashboard:' + since,
    (signal) => apiDashboard.summary(since || undefined, signal), true, true)
  const recent = useApiQuery('dashboard:recent:' + role, (signal) =>
    apiInvestigations.list({ limit: 5, reviewQueue: role === 'reviewer', signal }),
  role !== 'analyst', true)
  const health = useApiQuery('dashboard:health', (signal) => apiHealth.check(signal),
    role === 'administrator', true)
  const stats = summary.data
  const sharedMetrics = stats ? {
    totalInvestigations: stats.totalInvestigations,
    active: stats.active,
    completed: stats.completed,
    failed: stats.failed,
  } : {}
  const metrics = stats ? {
    ...sharedMetrics,
    ...(role !== 'reviewer' ? {
      totalComplaints: stats.totalComplaints, pending: stats.pending,
      processed: stats.processed, totalIndicators: stats.totalIndicators,
    } : {}),
    ...(role === 'administrator' || role === 'reviewer' ? { reviewQueue: stats.reviewQueue } : {}),
    ...(role !== 'analyst' ? { evidenceBytes: stats.evidenceBytes } : {}),
  } : {}
  const distributions: Record<string, Record<string, number>> = stats ? {
    investigationStatus: stats.investigations,
    riskLevels: stats.riskLevels,
    ...(role !== 'reviewer' ? { indicatorTypes: stats.indicatorTypes, categories: stats.categories } : {}),
    ...(role !== 'analyst' ? { evidenceTypes: stats.evidenceTypes } : {}),
    ...(role === 'administrator' ? { agents: stats.agents } : {}),
  } : {}

  return <div className="dash-root">
    <PageHeader title={t('shell.dashboard')} description={t('auth.roles.' + role)}>
      <button className="btn outline" disabled={summary.loading || recent.loading || health.loading}
        onClick={() => {
          summary.reload()
          recent.reload()
          health.reload()
        }}>{t('phase57.refresh')}</button>
    </PageHeader>
    {officer && <p>{officer.username}</p>}
    <div className="row">
      {shortcuts[role].map(([path, label]) => <Link key={path} className="btn outline" to={path}>{t(label)}</Link>)}
    </div>
    <label>{t('phase57.since')} <input type="date" value={since} onChange={(event) => setSince(event.target.value)} /></label>
    {summary.loading && <p role="status">{t('phase57.loading')}</p>}
    {summary.errorKey && <p role="alert">{t(summary.errorKey)} {stats && t('phase57.stale')}</p>}
    {summary.updatedAt && <p>{t('phase57.lastRefresh')} <time dateTime={summary.updatedAt}>
      {formatIstDateTime(summary.updatedAt, i18n.language)}</time></p>}
    {role === 'administrator' && <p>{t('phase57.backendStatus')} {health.errorKey
      ? t(health.errorKey) : health.data?.status ?? t('phase57.unreported')}</p>}
    {stats && <>
      <div className="dash-stats-grid">
        {Object.entries(metrics).map(([key, value]) => <DashboardStatCard key={key}
          label={t('phase57.metrics.' + key)} value={value} icon={Activity} />)}
      </div>
      <section className="stack">
        <h2>{t('phase57.breakdowns')}</h2>
        <div className="dash-charts-grid">
          {Object.entries(distributions).map(([key, counts]) => <CategoryBarChart key={key}
            title={t('phase57.metrics.' + key)} labelHeader={t('phase57.group')}
            data={Object.entries(counts).map(([key, value]) => ({ key, label: key, value }))} />)}
        </div>
      </section>
    </>}
    {role !== 'analyst' && <section className="card stack">
      <h2>{t(role === 'reviewer' ? 'phase57.reviewCases' : 'phase57.recentCases')}</h2>
      <p>{t('phase57.recentScope')}</p>
      {recent.loading && <p role="status">{t('phase57.loading')}</p>}
      {recent.errorKey && <p role="alert">{t(recent.errorKey)} {recent.data && t('phase57.stale')}</p>}
      {recent.data && (recent.data.items.length ? <ul className="stack">
        {recent.data.items.map((item) => <li key={item.id}>
          <Link to={`${role === 'reviewer' ? '/reviews' : '/investigations'}/${encodeURIComponent(item.id)}`}>{item.id}</Link>
          {' · '}{item.status}{' · '}{item.reviewStatus}
        </li>)}
      </ul> : <p>{t('dashboard.noChartData')}</p>)}
    </section>}
  </div>
}
