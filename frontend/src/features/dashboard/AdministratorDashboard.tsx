import {
  ClipboardCheck,
  ClipboardList,
  FolderSearch,
  ScrollText,
  Server,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type {
  DashboardFilter,
  DashboardSummary,
  InvestigationStatus,
  Officer,
} from '../../types/domain/models'
import { Alert, Card, EmptyState } from '../../components/ui/Display'
import { DashboardStatCard } from './components/DashboardStatCard'
import {
  DashboardQuickActions,
  type QuickActionDef,
} from './components/DashboardQuickActions'
import { DashboardActivityList } from './components/DashboardActivityList'
import { TrendAreaChart } from './charts/TrendAreaChart'
import { CategoryBarChart } from './charts/CategoryBarChart'
import { DistributionDonutChart } from './charts/DistributionDonutChart'
import { semanticColor, useChartPalette } from './charts/chartTheme'
import {
  formatIstDateKey,
  formatIstDateTime,
  formatNumber,
  serviceLabel,
  statusLabel,
  statusTone,
  toSortedEntries,
} from './utils/format'

const adminActions: readonly QuickActionDef[] = [
  {
    moduleId: 'officers',
    labelKey: 'dashboard.actions.manageOfficers',
    descriptionKey: 'dashboard.actions.manageOfficersDesc',
  },
  {
    moduleId: 'audit',
    labelKey: 'dashboard.actions.viewAudit',
    descriptionKey: 'dashboard.actions.viewAuditDesc',
  },
  {
    moduleId: 'systemStatus',
    labelKey: 'dashboard.actions.systemStatus',
    descriptionKey: 'dashboard.actions.systemStatusDesc',
  },
  {
    moduleId: 'settings',
    labelKey: 'dashboard.actions.prototypeData',
    descriptionKey: 'dashboard.actions.prototypeDataDesc',
  },
  {
    moduleId: 'newComplaint',
    labelKey: 'dashboard.actions.newComplaint',
    descriptionKey: 'dashboard.actions.newComplaintDesc',
  },
  {
    moduleId: 'newInvestigation',
    labelKey: 'dashboard.actions.newInvestigation',
    descriptionKey: 'dashboard.actions.newInvestigationDesc',
  },
  {
    moduleId: 'reviews',
    labelKey: 'dashboard.actions.reviews',
    descriptionKey: 'dashboard.actions.reviewsDesc',
  },
]

export function AdministratorDashboard({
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
  const admin = summary.adminStats

  if (!admin) return null

  const officersByRoleData = toSortedEntries(admin.officersByRole).map(
    ([key, value]) => ({
      key,
      label: t('auth.roles.' + key, { defaultValue: key }),
      value,
      color: semanticColor(key, palette),
    }),
  )

  const complaintsOverTimeData = toSortedEntries(summary.byDate, 'key-asc').map(
    ([key, value]) => ({
      key,
      label: formatIstDateKey(key, i18n.language),
      value,
    }),
  )

  const statusData = toSortedEntries(summary.byStatus).map(([key, value]) => ({
    key,
    label: statusLabel(key, t),
    value,
    color: semanticColor(key, palette),
  }))

  const auditOutcomeData = toSortedEntries(admin.auditByOutcome).map(
    ([key, value]) => ({
      key,
      label: statusLabel(key, t),
      value,
      color: semanticColor(key, palette),
    }),
  )

  const auditActionData = toSortedEntries(admin.auditByAction)
    .slice(0, 8)
    .map(([key, value]) => ({
      key,
      label: key,
      value,
    }))

  const dbEntries: [string, number][] = Object.entries(admin.prototypeDb)

  return (
    <>
      <section aria-labelledby="admin-metrics" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="admin-metrics">{t('dashboard.sections.keyMetrics')}</h2>
          <small>{t('dashboard.filteredNote')}</small>
        </div>
        <div className="dash-stats-grid">
          <DashboardStatCard
            label={t('dashboard.metrics.totalOfficers')}
            value={admin.totalOfficers}
            icon={Users}
            note={t('dashboard.allTimeNote')}
            to="/admin/officers"
            accent="maroon"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.activeOfficers')}
            value={admin.activeOfficers}
            icon={UserCheck}
            note={t('dashboard.allTimeNote')}
            accent="success"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.disabledOfficers')}
            value={admin.disabledOfficers}
            icon={UserX}
            note={t('dashboard.allTimeNote')}
            accent={admin.disabledOfficers > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.serviceAvailability')}
            value={`${formatNumber(admin.availableServices, i18n.language)} / ${formatNumber(admin.totalServices, i18n.language)}`}
            icon={Server}
            note={t('dashboard.metrics.ofTotal', {
              available: formatNumber(admin.availableServices, i18n.language),
              total: formatNumber(admin.totalServices, i18n.language),
            })}
            to="/admin/system"
            accent="gold"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.totalComplaints')}
            value={summary.totalComplaints}
            icon={ClipboardList}
            note={t('dashboard.filteredNote')}
            to="/complaints"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.totalInvestigations')}
            value={summary.totalInvestigations}
            icon={FolderSearch}
            note={t('dashboard.filteredNote')}
            to="/investigations"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.eligiblePendingReviews')}
            value={summary.eligiblePendingReviews}
            icon={ClipboardCheck}
            note={t('dashboard.metrics.excludesSelf')}
            to="/reviews"
            accent={summary.eligiblePendingReviews > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('dashboard.metrics.auditEvents')}
            value={admin.auditEventCount}
            icon={ScrollText}
            note={t('dashboard.filteredNote')}
            to="/admin/audit"
          />
        </div>
      </section>

      <section aria-labelledby="admin-charts" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="admin-charts">{t('dashboard.sections.analytics')}</h2>
        </div>
        <div className="dash-charts-grid">
          <CategoryBarChart
            title={t('dashboard.charts.officersByRole')}
            subtitle={t('dashboard.charts.allTimeSub')}
            labelHeader={t('dashboard.tables.role')}
            data={officersByRoleData}
          />
          <TrendAreaChart
            title={t('dashboard.charts.complaintsOverTime')}
            subtitle={t('dashboard.charts.complaintsSub')}
            data={complaintsOverTimeData}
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
            title={t('dashboard.charts.auditByOutcome')}
            subtitle={t('dashboard.charts.auditSub')}
            labelHeader={t('dashboard.tables.outcome')}
            data={auditOutcomeData}
          />
          <CategoryBarChart
            title={t('dashboard.charts.auditByAction')}
            subtitle={t('dashboard.charts.auditSub')}
            labelHeader={t('dashboard.tables.action')}
            data={auditActionData}
            horizontal
          />
        </div>
      </section>

      <section aria-labelledby="admin-ops" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="admin-ops">{t('dashboard.sections.operations')}</h2>
        </div>
        <div className="dash-panels-grid">
          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.systemHealth')}</h3>
              <Link className="dash-panel-link" to="/admin/system">
                {t('dashboard.openModule')}
              </Link>
            </div>
            <Alert tone="warning">{t('dashboard.simulatedHealthNotice')}</Alert>
            <div className="table-wrap" tabIndex={0}>
              <table className="dash-table">
                <thead>
                  <tr>
                    <th scope="col">{t('dashboard.tables.service')}</th>
                    <th scope="col">{t('dashboard.tables.status')}</th>
                    <th scope="col">{t('dashboard.tables.mode')}</th>
                  </tr>
                </thead>
                <tbody>
                  {admin.systemServices.map((service) => (
                    <tr key={service.id}>
                      <td>{serviceLabel(service.id, t)}</td>
                      <td>
                        <span
                          className="dash-badge"
                          style={{
                            ['--tone' as string]: statusTone(service.status),
                          }}
                        >
                          {statusLabel(service.status, t)}
                        </span>
                      </td>
                      <td>{t('dashboard.tables.simulated')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.recentAudit')}</h3>
              <Link className="dash-panel-link" to="/admin/audit">
                {t('dashboard.openModule')}
              </Link>
            </div>
            <DashboardActivityList events={admin.recentAuditEvents} showActor />
          </Card>

          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.accountStatus')}</h3>
              <Link className="dash-panel-link" to="/admin/officers">
                {t('dashboard.openModule')}
              </Link>
            </div>
            <div className="table-wrap" tabIndex={0}>
              <table className="dash-table">
                <thead>
                  <tr>
                    <th scope="col">{t('dashboard.tables.officer')}</th>
                    <th scope="col">{t('dashboard.tables.username')}</th>
                    <th scope="col">{t('dashboard.tables.role')}</th>
                    <th scope="col">{t('dashboard.tables.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {admin.accountSummary.map((account) => (
                    <tr key={account.id}>
                      <td>{account.name}</td>
                      <td className="dash-mono">{account.username}</td>
                      <td>{t('auth.roles.' + account.role)}</td>
                      <td>
                        <span
                          className="dash-badge"
                          style={{
                            ['--tone' as string]: account.active
                              ? 'var(--success)'
                              : 'var(--error)',
                          }}
                        >
                          {t(
                            account.active
                              ? 'dashboard.tables.active'
                              : 'dashboard.tables.disabled',
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="dash-panel">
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

          <Card className="dash-panel dash-panel-wide">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.prototypeDb')}</h3>
              <Link className="dash-panel-link" to="/admin/system">
                {t('dashboard.actions.systemStatus')}
              </Link>
            </div>
            <dl className="dash-db-grid">
              {dbEntries.map(([entity, count]) => (
                <div key={entity} className="dash-db-item">
                  <dt>{t('mock.entities.' + entity, { defaultValue: entity })}</dt>
                  <dd>{formatNumber(count, i18n.language)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </section>

      <DashboardQuickActions officer={officer} actions={adminActions} />
    </>
  )
}
