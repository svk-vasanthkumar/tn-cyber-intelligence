import {
  ClipboardList,
  Fingerprint,
  Layers,
  Network,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type {
  ComplaintCategory,
  DashboardFilter,
  DashboardSummary,
  Officer,
} from '../../types/domain/models'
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
  categoryLabel,
  formatIstDateKey,
  formatNumber,
  indicatorTypeLabel,
  riskLabel,
  toSortedEntries,
} from './utils/format'

const analystActions: readonly QuickActionDef[] = [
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
    moduleId: 'graph',
    labelKey: 'dashboard.actions.graph',
    descriptionKey: 'dashboard.actions.graphDesc',
  },
  {
    moduleId: 'riskAssessment',
    labelKey: 'dashboard.actions.risk',
    descriptionKey: 'dashboard.actions.riskDesc',
  },
  {
    moduleId: 'reports',
    labelKey: 'dashboard.actions.reports',
    descriptionKey: 'dashboard.actions.reportsDesc',
  },
]

export function AnalystDashboard({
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

  const categoryData = toSortedEntries(summary.byCategory).map(([key, value]) => ({
    key,
    label: categoryLabel(key, t),
    value,
  }))

  const districtData = toSortedEntries(summary.byDistrict).map(([key, value]) => ({
    key,
    label: key,
    value,
  }))

  const indicatorTypeData = toSortedEntries(summary.indicatorsByType).map(
    ([key, value]) => ({
      key,
      label: indicatorTypeLabel(key, t),
      value,
    }),
  )

  const trendData = toSortedEntries(summary.byDate, 'key-asc').map(
    ([key, value]) => ({
      key,
      label: formatIstDateKey(key, i18n.language),
      value,
    }),
  )

  const riskData = toSortedEntries(summary.byRisk).map(([key, value]) => ({
    key,
    label: riskLabel(key as 'low' | 'medium' | 'high' | 'critical', t),
    value,
    color: semanticColor(key, palette),
  }))

  const clusterSizeData = summary.largestClusters.map((cluster) => ({
    key: cluster.id,
    label: cluster.id,
    value: cluster.complaintCount,
  }))

  return (
    <>
      <Alert tone="info">{t('dashboard.preliminaryNotice')}</Alert>

      <section aria-labelledby="ana-metrics" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="ana-metrics">{t('dashboard.sections.keyMetrics')}</h2>
          <small>{t('dashboard.filteredNote')}</small>
        </div>
        <div className="dash-stats-grid" data-cols="3">
          <DashboardStatCard
            label={t('dashboard.metrics.accessibleComplaints')}
            value={summary.totalComplaints}
            icon={ClipboardList}
            note={t('dashboard.filteredNote')}
            to="/complaints"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.uniqueIndicators')}
            value={summary.totalIndicators}
            icon={Fingerprint}
            note={t('dashboard.metrics.distinctFrom')}
            to="/intelligence/indicators"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.indicatorOccurrences')}
            value={summary.indicatorOccurrences}
            icon={TrendingUp}
            note={t('dashboard.metrics.occurrencesNote')}
            accent="gold"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.correlationClusters')}
            value={summary.clusterCount}
            icon={Layers}
            note={`${t('dashboard.metrics.sharedIndicators')}: ${formatNumber(summary.sharedIndicatorCount, i18n.language)}`}
            to="/intelligence/correlation"
            accent="maroon"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.riskAssessed')}
            value={summary.withRiskAssessmentCount}
            icon={Network}
            note={t('dashboard.charts.preliminarySub')}
            to="/investigations/risk"
          />
          <DashboardStatCard
            label={t('dashboard.metrics.highRiskFindings')}
            value={summary.highRiskFindingsCount}
            icon={ShieldAlert}
            note={t('dashboard.charts.preliminarySub')}
            accent={summary.highRiskFindingsCount > 0 ? 'warning' : 'primary'}
          />
        </div>
      </section>

      <section aria-labelledby="ana-charts" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="ana-charts">{t('dashboard.sections.analytics')}</h2>
        </div>
        <div className="dash-charts-grid">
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
          <CategoryBarChart
            title={t('dashboard.charts.districtDistribution')}
            subtitle={t('dashboard.charts.complaintsSub')}
            labelHeader={t('dashboard.tables.district')}
            data={districtData}
            horizontal
            selectedKey={filter.district || null}
            onSelect={(key) =>
              onPatchFilter({
                district: filter.district === key ? '' : key,
              })
            }
            onClearSelection={() => onPatchFilter({ district: '' })}
          />
          <CategoryBarChart
            title={t('dashboard.charts.indicatorTypes')}
            subtitle={t('dashboard.metrics.distinctFrom')}
            labelHeader={t('dashboard.tables.type')}
            data={indicatorTypeData}
          />
          <TrendAreaChart
            title={t('dashboard.charts.complaintsOverTime')}
            subtitle={t('dashboard.charts.complaintsSub')}
            data={trendData}
          />
          <DistributionDonutChart
            title={t('dashboard.charts.riskDistribution')}
            subtitle={t('dashboard.charts.preliminarySub')}
            labelHeader={t('dashboard.tables.risk')}
            data={riskData}
          />
          <CategoryBarChart
            title={t('dashboard.charts.clusterSizes')}
            subtitle={t('dashboard.charts.clusterSub')}
            labelHeader={t('dashboard.tables.cluster')}
            data={clusterSizeData}
          />
        </div>
      </section>

      <section aria-labelledby="ana-ops" className="dash-section">
        <div className="dash-section-heading">
          <h2 id="ana-ops">{t('dashboard.sections.operations')}</h2>
        </div>
        <div className="dash-panels-grid">
          <Card className="dash-panel">
            <div className="dash-panel-head">
              <h3>{t('dashboard.panels.frequentIndicators')}</h3>
              <Link className="dash-panel-link" to="/intelligence/indicators">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.topIndicators.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.indicator')}</th>
                      <th scope="col">{t('dashboard.tables.type')}</th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.occurrences')}
                      </th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.complaints')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.topIndicators.map((item) => (
                      <tr key={item.id}>
                        <td className="dash-mono">{item.normalized}</td>
                        <td>{indicatorTypeLabel(item.type, t)}</td>
                        <td className="dash-num">
                          {formatNumber(item.occurrenceCount, i18n.language)}
                        </td>
                        <td className="dash-num">
                          {formatNumber(item.complaintCount, i18n.language)}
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
              <h3>{t('dashboard.panels.largestClusters')}</h3>
              <Link className="dash-panel-link" to="/intelligence/correlation">
                {t('dashboard.openModule')}
              </Link>
            </div>
            {summary.largestClusters.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.cluster')}</th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.complaints')}
                      </th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.sharedIndicators')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.largestClusters.map((cluster) => (
                      <tr key={cluster.id}>
                        <td className="dash-mono">{cluster.id}</td>
                        <td className="dash-num">
                          {formatNumber(cluster.complaintCount, i18n.language)}
                        </td>
                        <td className="dash-num">
                          {formatNumber(cluster.indicatorCount, i18n.language)}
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
              <h3>{t('dashboard.panels.recentFindings')}</h3>
              <Link className="dash-panel-link" to="/investigations/risk">
                {t('dashboard.actions.risk')}
              </Link>
            </div>
            {summary.recentFindings.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.investigation')}</th>
                      <th scope="col">{t('dashboard.tables.summary')}</th>
                      <th scope="col">{t('dashboard.tables.risk')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.recentFindings.map((finding) => (
                      <tr key={finding.id}>
                        <td className="dash-mono">{finding.investigationId}</td>
                        <td className="dash-wrap">{finding.summary}</td>
                        <td>
                          {finding.riskLevel ? (
                            <RiskBadge risk={finding.riskLevel} />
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
              <h3>{t('dashboard.panels.districtSummary')}</h3>
              <Link className="dash-panel-link" to="/intelligence/graph">
                {t('dashboard.actions.graph')}
              </Link>
            </div>
            {districtData.length === 0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.district')}</th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.complaints')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {districtData.map((entry) => (
                      <tr key={entry.key}>
                        <td>{entry.label}</td>
                        <td className="dash-num">
                          {formatNumber(entry.value, i18n.language)}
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
              <h3>{t('dashboard.panels.sharedRelationships')}</h3>
              <Link className="dash-panel-link" to="/intelligence/graph">
                {t('dashboard.actions.graph')}
              </Link>
            </div>
            {summary.topIndicators.filter((i) => i.complaintCount >= 2).length ===
            0 ? (
              <div className="dash-empty-inline">
                <EmptyState title={t('dashboard.noRecords')} />
              </div>
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('dashboard.tables.indicator')}</th>
                      <th scope="col">{t('dashboard.tables.type')}</th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.complaints')}
                      </th>
                      <th scope="col" className="dash-num">
                        {t('dashboard.tables.occurrences')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.topIndicators
                      .filter((i) => i.complaintCount >= 2)
                      .map((item) => (
                        <tr key={'rel-' + item.id}>
                          <td className="dash-mono">{item.normalized}</td>
                          <td>{indicatorTypeLabel(item.type, t)}</td>
                          <td className="dash-num">
                            {formatNumber(item.complaintCount, i18n.language)}
                          </td>
                          <td className="dash-num">
                            {formatNumber(item.occurrenceCount, i18n.language)}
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

      <DashboardQuickActions officer={officer} actions={analystActions} />
    </>
  )
}
