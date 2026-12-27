import {
  Activity,
  Archive,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Fingerprint,
  FolderCheck,
  UserCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type {
  ComplaintCategory,
  DashboardFilter,
  DashboardSummary,
  InvestigationStatus,
  Officer,
} from '../../types/domain/models'
import {
  Card,
  EmptyState,
  ProgressBar,
  RiskBadge,
} from '../../components/ui/Display'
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
  categoryLabel,
  formatIstDateKey,
  formatIstDateTime,
  formatScope,
  statusLabel,
  statusTone,
  toSortedEntries,
} from './utils/format'

const investigatorActions: readonly QuickActionDef[] = [
  {
    moduleId: 'newComplaint',
    labelKey: 'dashboard.actions.newComplaint',
    descriptionKey: 'dashboard.actions.newComplaintDesc',
  },
  {
    moduleId: 'bulkImport',
    labelKey: 'dashboard.actions.bulkImport',
    descriptionKey: 'dashboard.actions.bulkImportDesc',
  },
  {
    moduleId: 'indicators',
    labelKey: 'dashboard.actions.indicators',
    descriptionKey: 'dashboard.actions.indicatorsDesc',
  },
  {
    moduleId: 'clusters',
    labelKey: 'dashboard.actions.clusters',
    descriptionKey: 'dashboard.actions.clustersDesc',
  },
  {
    moduleId: 'newInvestigation',
    labelKey: 'dashboard.actions.newInvestigation',
    descriptionKey: 'dashboard.actions.newInvestigationDesc',
  },
  {
    moduleId: 'agents',
    labelKey: 'dashboard.actions.agents',
    descriptionKey: 'dashboard.actions.agentsDesc',
  },
  {
    moduleId: 'evidence',
    labelKey: 'dashboard.actions.evidence',
    descriptionKey: 'dashboard.actions.evidenceDesc',
  },
]

export function InvestigatorDashboard({
  officer,
  summary,
  filter,
  onPatchFilter,
}: {
  officer: Officer
  summary: DashboardSummary
  filter: DashboardFilter
  onPatchFilter: (patch: Partial<DashboardFilter>) => void
}) {
  const { t, i18n } = useTranslation()
  const palette = useChartPalette()

  const complaintsOverTimeData = toSortedEntries(summary.byDate, 'key-asc').map(
    ([key, value]) => ({
      key,
      label: formatIstDateKey(key, i18n.language),
      value,
    }),
  )

  const categoryData = toSortedEntries(summary.byCategory).map(([key, value]) => ({
    key,
    label: categoryLabel(key, t),
    value,
  }))

  const statusData = toSortedEntries(summary.byStatus).map(([key, value]) => ({
    key,
    label: statusLabel(key, t),
    value,
    color: semanticColor(key, palette),
  }))

  const agentStatusData = toSortedEntries(summary.byAgentStatus).map(
    ([key, value]) => ({
      key,
      label: statusLabel(key, t),
      value,
      color: semanticColor(key, palette),
    }),
  )

  return (
    <>
      <section aria-labelledby="inv-metrics" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="inv-metrics">{t('dashboard.sections.keyMetrics')}</h2>
          <small>
            {t('dashboard.metrics.personalOwned', {
              count: summary.ownedInvestigationsCount,
            })}
          </small>
        </div>
        <div className="dash-stats-grid">
          <DashboardStatCard
            label={t('dashboard.metrics.accessibleComplaints')}
            value={summary.totalComplaints}
            icon={ClipboardList}
            note={t('dashboard.filteredNote')}
            to="/complaints"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.assignedComplaints')}
            value={summary.assignedComplaints}
            icon={UserCheck}
            note={t('dashboard.notTrackedSchema')}
            accent="maroon"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.pendingExtraction')}
            value={summary.pendingExtractionCount}
            icon={Clock3}
            note={t('dashboard.filteredNote')}
            accent={summary.pendingExtractionCount > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.uniqueIndicators')}
            value={summary.totalIndicators}
            icon={Fingerprint}
            note={t('dashboard.metrics.distinctFrom')}
            to="/intelligence/indicators"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.activeInvestigations')}
            value={summary.activeInvestigationsCount}
            icon={Activity}
            note={t('dashboard.metrics.queuedPlusRunning')}
            to="/investigations"
            accent="primary"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.completedOrPartial')}
            value={summary.completedOrPartialCount}
            icon={FolderCheck}
            note={t('dashboard.metrics.personalOwned', {
              count: summary.ownedInvestigationsCount,
            })}
            accent="success"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.evidenceRecords')}
            value={summary.evidenceCount}
            icon={Archive}
            note={t('dashboard.filteredNote')}
            to="/evidence"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.awaitingReview')}
            value={summary.investigationsAwaitingReview}
            icon={ClipboardCheck}
            note={t('dashboard.filteredNote')}
            accent={
              summary.investigationsAwaitingReview > 0 ? 'warning' : 'primary'
            }
          />
        </div>
      </section>

      <section aria-labelledby="inv-charts" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="inv-charts">{t('dashboard.sections.analytics')}</h2>
        </div>
        <div className="dash-charts-grid">
          <TrendAreaChart
            title={t('dashboard.charts.complaintsOverTime')}
            subtitle={t('dashboard.charts.complaintsSub')}
            data={complaintsOverTimeData}
          />
          <CategoryBarChart
            title={t('dashboard.charts.complaintCategories')}
            subtitle={t('dashboard.charts.complaintsSub')}
            labelHeader={t('dashboard.charts.categoryLabel')}
            data={categoryData}
            horizontal
            selectedKey={filter.category || null}
            onSelect={(key) =>
              onPatchFilter({
                category:
                  filter.category === key
                    ? ''
                    : (key as ComplaintCategory | 'unclassified'),
              })
            }
            onClearSelection={() => onPatchFilter({ category: '' })}
          />
          <DistributionDonutChart
            title={t('dashboard.charts.investigationStatus')}
            subtitle={t('dashboard.charts.investigationsSub')}
            labelHeader={t('dashboard.tables.status')}
            data={statusData}
            selectedKey={filter.investigationStatus || null}
            onSelect={(key) =>
              onPatchFilter({
                investigationStatus:
                  filter.investigationStatus === key
                    ? ''
                    : (key as InvestigationStatus),
              })
            }
            onClearSelection={() => onPatchFilter({ investigationStatus: '' })}
          />
          <CategoryBarChart
            title={t('dashboard.charts.agentExecutionStatus')}
            subtitle={t('dashboard.charts.investigationsSub')}
            labelHeader={t('dashboard.tables.status')}
            data={agentStatusData}
          />
        </div>
      </section>

      <section aria-labelledby="inv-ops" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="inv-ops">{t('dashboard.sections.operations')}</h2>
        </div>
        <div className="dash-panels-grid">
          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.myInvestigations')}</h3>
              <Link className="dash-panel-link" to="/investigations">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.ownedInvestigations.length === 0 ? (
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
                    </tr>
                  </thead>
                  <tbody>
                    {summary.ownedInvestigations.map((inv) => (
                      <tr key={inv.id}>
                        <td className="dash-mono">
                          <Link
                            to={`/investigations/${encodeURIComponent(inv.id)}`}
                          >
                            {inv.id}
                          </Link>
                        </td>
                        <td className="dash-mono">{formatScope(inv.scope)}</td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{
                              ['--tone' as string]: statusTone(inv.status),
                            }}
                          >
                            {statusLabel(inv.status, t)}
                          </span>
                        </td>
                        <td>
                          {inv.riskLevel ? (
                            <RiskBadge risk={inv.riskLevel} />
                          ) : (
                            t('dashboard.statuses.unassessed')
                          )}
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
              <h3>{t('dashboard.panels.recentComplaints')}</h3>
              <Link className="dash-panel-link" to="/complaints">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.recentComplaints.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.reference')}</th>
                      <th scope="col">{t('dashboard.tables.district')}</th>
                      <th scope="col">{t('dashboard.tables.category')}</th>
                      <th scope="col">{t('dashboard.tables.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.recentComplaints.map((complaint) => (
                      <tr key={complaint.id}>
                        <td className="dash-mono">{complaint.reference}</td>
                        <td>{complaint.district}</td>
                        <td>
                          {categoryLabel(
                            complaint.category ?? 'unclassified',
                            t,
                          )}
                        </td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{
                              ['--tone' as string]: statusTone(complaint.status),
                            }}
                          >
                            {statusLabel(complaint.status, t)}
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
              <h3>{t('dashboard.panels.investigationProgress')}</h3>
              <Link className="dash-panel-link" to="/investigations/agents">
                {t('dashboard.actions.agents')}
              </Link>
            </div>
            {summary.ownedInvestigations.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="dash-progress-list">
                {summary.ownedInvestigations.slice(0, 5).map((inv) => {
                  const pct =
                    inv.totalAgents > 0
                      ? Math.round((inv.completedAgents / inv.totalAgents) * 100)
                      : 0
                  return (
                    <div key={inv.id} className="dash-progress-item">
                      <ProgressBar
                        label={`${inv.id} · ${statusLabel(inv.status, t)}`}
                        value={pct}
                      />
                      <div className="dash-progress-meta">
                        <span>
                          {t('dashboard.tables.progress')}: {inv.completedAgents}/
                          {inv.totalAgents}
                        </span>
                        <span>
                          {formatIstDateTime(inv.updatedAt, i18n.language)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.recentEvidence')}</h3>
              <Link className="dash-panel-link" to="/evidence">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.recentEvidence.length === 0 ? (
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
                    {summary.recentEvidence.map((item) => (
                      <tr key={item.id}>
                        <td className="dash-mono">{item.id}</td>
                        <td className="dash-mono">{item.investigationId}</td>
                        <td>
                          <span
                            className="dash-badge"
                            style={{
                              ['--tone' as string]: statusTone(item.integrity),
                            }}
                          >
                            {statusLabel(item.integrity, t)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="dash-panel dash-panel-wide">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.attention')}</h3>
            </div>
            {summary.casesRequiringAttention.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.kind')}</th>
                      <th scope="col">{t('dashboard.tables.reference')}</th>
                      <th scope="col">{t('dashboard.tables.status')}</th>
                      <th scope="col">{t('dashboard.tables.time')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.casesRequiringAttention.map((item) => (
                      <tr key={item.kind + '-' + item.id}>
                        <td>{t('dashboard.attentionKinds.' + item.kind)}</td>
                        <td className="dash-mono">{item.reference}</td>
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
                        <td>{formatIstDateTime(item.createdAt, i18n.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </section>

      <DashboardQuickActions officer={officer} actions={investigatorActions} />
    </>
  )
}
