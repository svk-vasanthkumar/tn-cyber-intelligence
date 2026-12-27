import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CornerUpLeft,
  Files,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { DashboardSummary, Officer } from '../../types/domain/models'
import { Alert, Card, EmptyState, RiskBadge } from '../../components/ui/Display'
import { DashboardStatCard } from './components/DashboardStatCard'
import {
  DashboardQuickActions,
  type QuickActionDef,
} from './components/DashboardQuickActions'
import { TrendAreaChart } from './charts/TrendAreaChart'
import { CategoryBarChart } from './charts/CategoryBarChart'
import { DistributionDonutChart } from './charts/DistributionDonutChart'
import { semanticColor, useChartPalette } from './charts/chartTheme'
import {
  formatIstDateKey,
  formatIstDateTime,
  formatNumber,
  formatScope,
  riskLabel,
  statusLabel,
  statusTone,
  toSortedEntries,
} from './utils/format'

const reviewerActions: readonly QuickActionDef[] = [
  {
    moduleId: 'reviews',
    labelKey: 'dashboard.actions.reviews',
    descriptionKey: 'dashboard.actions.reviewsDesc',
  },
  {
    moduleId: 'riskAssessment',
    labelKey: 'dashboard.actions.risk',
    descriptionKey: 'dashboard.actions.riskDesc',
  },
  {
    moduleId: 'evidence',
    labelKey: 'dashboard.actions.evidence',
    descriptionKey: 'dashboard.actions.evidenceDesc',
  },
  {
    moduleId: 'reports',
    labelKey: 'dashboard.actions.reports',
    descriptionKey: 'dashboard.actions.reportsDesc',
  },
]

export function ReviewerDashboard({
  officer,
  summary,
}: {
  officer: Officer
  summary: DashboardSummary
}) {
  const { t, i18n } = useTranslation()
  const palette = useChartPalette()

  const modifiedCount = summary.evidenceByIntegrity.modified ?? 0
  const uncheckedCount = summary.evidenceByIntegrity.unchecked ?? 0
  const verifiedCount = summary.evidenceByIntegrity.verified ?? 0

  const decisionData = toSortedEntries(summary.reviewDecisionDistribution).map(
    ([key, value]) => ({
      key,
      label: statusLabel(key, t),
      value,
      color: semanticColor(key, palette),
    }),
  )

  const pendingRiskData = toSortedEntries(summary.pendingReviewByRisk).map(
    ([key, value]) => ({
      key,
      label: riskLabel(key as 'low' | 'medium' | 'high' | 'critical' | 'unassessed', t),
      value,
      color: semanticColor(key, palette),
    }),
  )

  const reviewTrendData = toSortedEntries(
    summary.reviewActivityByDate,
    'key-asc',
  ).map(([key, value]) => ({
    key,
    label: formatIstDateKey(key, i18n.language),
    value,
  }))

  const oldestPending = [...summary.priorityReviewQueue].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )

  const highRiskPending = summary.priorityReviewQueue.filter(
    (item) => item.riskLevel === 'high' || item.riskLevel === 'critical',
  )

  return (
    <>
      <Alert tone="warning">{t('dashboard.preliminaryNotice')}</Alert>

      <section aria-labelledby="rev-metrics" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="rev-metrics">{t('dashboard.sections.keyMetrics')}</h2>
          <small>{t('dashboard.metrics.excludesSelf')}</small>
        </div>
        <div className="dash-stats-grid">
          <DashboardStatCard
            label={t('dashboard.metrics.eligiblePendingReviews')}
            value={summary.eligiblePendingReviews}
            icon={ClipboardCheck}
            note={t('dashboard.metrics.excludesSelf')}
            to="/reviews"
            accent={summary.eligiblePendingReviews > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.highRiskPending')}
            value={summary.highRiskPendingReviews}
            icon={ShieldAlert}
            note={t('dashboard.charts.preliminarySub')}
            accent={summary.highRiskPendingReviews > 0 ? 'error' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.completedReviews')}
            value={summary.totalReviews}
            icon={ClipboardList}
            note={t('dashboard.filteredNote')}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.approvedReviews')}
            value={summary.approvedReviews}
            icon={CheckCircle2}
            note={t('dashboard.filteredNote')}
            accent="success"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.returnedReviews')}
            value={summary.returnedReviews}
            icon={CornerUpLeft}
            note={t('dashboard.metrics.includesReturned')}
            accent={summary.returnedReviews > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.integrityWarnings')}
            value={modifiedCount}
            icon={AlertTriangle}
            note={t('dashboard.metrics.uncheckedEvidence', {
              count: uncheckedCount,
            })}
            to="/evidence"
            accent={modifiedCount > 0 ? 'error' : 'success'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.verifiedEvidence')}
            value={verifiedCount}
            icon={ShieldCheck}
            note={t('dashboard.metrics.modifiedEvidence', {
              count: modifiedCount,
            })}
            accent="success"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.reports')}
            value={summary.reportCount}
            icon={Files}
            note={t('dashboard.filteredNote')}
            to="/reports"
          />
        </div>
      </section>

      <section aria-labelledby="rev-charts" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="rev-charts">{t('dashboard.sections.analytics')}</h2>
        </div>
        <div className="dash-charts-grid">
          <DistributionDonutChart
            title={t('dashboard.charts.reviewDecisions')}
            subtitle={t('dashboard.charts.reviewsSub')}
            labelHeader={t('dashboard.tables.decision')}
            data={decisionData}
          />
          <CategoryBarChart
            title={t('dashboard.charts.pendingReviewRisk')}
            subtitle={t('dashboard.charts.preliminarySub')}
            labelHeader={t('dashboard.tables.risk')}
            data={pendingRiskData}
          />
          <TrendAreaChart
            title={t('dashboard.charts.reviewActivity')}
            subtitle={t('dashboard.charts.reviewsSub')}
            data={reviewTrendData}
            colorKey="maroon"
          />
        </div>
      </section>

      <section aria-labelledby="rev-ops" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="rev-ops">{t('dashboard.sections.operations')}</h2>
        </div>
        <div className="dash-panels-grid">
          <Card className="dash-panel dash-panel-wide">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.priorityQueue')}</h3>
              <Link className="dash-panel-link" to="/reviews">
                {t('dashboard.actions.reviews')}
              </Link>
            </div>
            {summary.priorityReviewQueue.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.investigation')}</th>
                      <th scope="col">{t('dashboard.tables.scope')}</th>
                      <th scope="col">{t('dashboard.tables.status')}</th>
                      <th scope="col">{t('dashboard.tables.risk')}</th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.score')}
                      </th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.evidence')}
                      </th>
                      <th scope="col">{t('dashboard.tables.time')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.priorityReviewQueue.map((item) => (
                      <tr key={item.investigationId}>
                        <td className="dash-mono">
                          <Link
                            to={`/investigations/${encodeURIComponent(item.investigationId)}`}
                          >
                            {item.investigationId}
                          </Link>
                        </td>
                        <td className="dash-mono">{formatScope(item.scope)}</td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{
                              ['--tone' as string]: statusTone(item.status),
                            }}
                          >
                            {statusLabel(item.status, t)}
                          </span>
                        </td>
                        <td>
                          {item.riskLevel ? (
                            <RiskBadge risk={item.riskLevel} />
                          ) : (
                            t('dashboard.statuses.unassessed')
                          )}
                        </td>
                        <td className="dash-num">
                          {item.riskScore !== null
                            ? formatNumber(item.riskScore, i18n.language)
                            : '—'}
                        </td>
                        <td className="dash-num">
                          {formatNumber(item.evidenceCount, i18n.language)}
                          {item.evidenceModifiedCount > 0 && (
                            <span
                              className="dash-badge"
                              style={{
                                marginLeft: '0.35rem',
                                ['--tone' as string]: 'var(--error)',
                              }}
                            >
                              {item.evidenceModifiedCount}
                            </span>
                          )}
                        </td>
                        <td>{formatIstDateTime(item.createdAt, i18n.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.oldestPending')}</h3>
            </div>
            {oldestPending.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <ul className="dash-activity-list">
                {oldestPending.slice(0, 5).map((item) => (
                  <li key={item.investigationId} className="dash-activity-item">
                    <div className="dash-activity-main">
                      <span className="dash-activity-title dash-mono">
                        {item.investigationId}
                      </span>
                      <span className="dash-activity-sub">
                        {formatScope(item.scope)} · {statusLabel(item.status, t)}
                      </span>
                    </div>
                    <small>
                      {formatIstDateTime(item.createdAt, i18n.language)}
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.highRiskPending')}</h3>
            </div>
            {highRiskPending.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <ul className="dash-activity-list">
                {highRiskPending.map((item) => (
                  <li key={item.investigationId} className="dash-activity-item">
                    <div className="dash-activity-main">
                      <span className="dash-activity-title dash-mono">
                        {item.investigationId}
                      </span>
                      <span className="dash-activity-sub">
                        {t('dashboard.tables.score')}:{' '}
                        {item.riskScore !== null
                          ? formatNumber(item.riskScore, i18n.language)
                          : '—'}
                      </span>
                    </div>
                    {item.riskLevel && <RiskBadge risk={item.riskLevel} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.integrityWarnings')}</h3>
              <Link className="dash-panel-link" to="/evidence">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.evidenceIntegrityWarnings.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.evidence')}</th>
                      <th scope="col">{t('dashboard.tables.investigation')}</th>
                      <th scope="col">{t('dashboard.tables.integrity')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.evidenceIntegrityWarnings.map((ev) => (
                      <tr key={ev.id}>
                        <td className="dash-mono">{ev.id}</td>
                        <td className="dash-mono">{ev.investigationId}</td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{ ['--tone' as string]: 'var(--error)' }}
                          >
                            {statusLabel(ev.integrity, t)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.recentDecisions')}</h3>
              <Link className="dash-panel-link" to="/reviews">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.recentReviews.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.investigation')}</th>
                      <th scope="col">{t('dashboard.tables.decision')}</th>
                      <th scope="col">{t('dashboard.tables.reviewer')}</th>
                      <th scope="col">{t('dashboard.tables.time')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.recentReviews.map((review) => (
                      <tr key={review.id}>
                        <td className="dash-mono">
                          <Link
                            to={`/investigations/${encodeURIComponent(review.investigationId)}`}
                          >
                            {review.investigationId}
                          </Link>
                        </td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{
                              ['--tone' as string]: statusTone(review.decision),
                            }}
                          >
                            {statusLabel(review.decision, t)}
                          </span>
                        </td>
                        <td className="dash-mono">{review.reviewerId}</td>
                        <td>
                          {formatIstDateTime(review.createdAt, i18n.language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </section>

      <DashboardQuickActions officer={officer} actions={reviewerActions} />
    </>
  )
}
