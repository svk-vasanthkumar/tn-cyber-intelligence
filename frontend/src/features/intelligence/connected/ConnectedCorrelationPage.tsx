import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Network, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiCorrelation } from '../../../services'
import { BACKEND_INDICATOR_TYPES } from '../../../services/http/dto/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import {
  sanitizeCsvCell,
  triggerTextDownload,
} from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INTEL_TABS = [
  { to: '/intelligence/correlation', labelKey: 'dashSimple.actions.relatedComplaints' },
  { to: '/intelligence/indicators', labelKey: 'dashSimple.actions.indicators' },
  { to: '/intelligence/graph', labelKey: 'shell.graph' },
  { to: '/intelligence/repository', labelKey: 'v3.nav.intelligenceRepository' },
]

export function ConnectedCorrelationPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'shared' | 'clusters'>('shared')
  const [minComplaints, setMinComplaints] = useState(2)
  const [indicatorType, setIndicatorType] = useState('')

  const { data, loading, errorKey, reload } = useApiQuery(
    `correlation:${minComplaints}:${indicatorType}`,
    (signal) =>
      Promise.all([
        apiCorrelation.sharedIndicators({
          minComplaints,
          indicatorType: indicatorType || undefined,
          signal,
        }),
        apiCorrelation.clusters({ minComplaints, signal }),
      ]).then(([shared, clusters]) => ({ shared, clusters })),
  )

  const shared = data?.shared ?? null
  const clusters = data?.clusters ?? null

  const handleExportSharedCsv = () => {
    if (!shared || shared.items.length === 0) return
    const header = [
      'indicator_type',
      'defanged_value',
      'complaint_count',
      'complaint_refs',
      'correlation_method',
      'review_status',
    ].map(sanitizeCsvCell).join(',')
    const lines = shared.items.map((item) =>
      [
        item.indicatorType,
        item.displayValue,
        String(item.complaintCount),
        item.complaints.map((c) => c.complaintRef).join('; '),
        item.correlationMethod,
        item.reviewStatus,
      ].map(sanitizeCsvCell).join(','),
    )
    triggerTextDownload(
      '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n',
      'tn-cyber-api-shared-indicators.csv',
      'text/csv;charset=utf-8',
    )
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.clusters')}
        description={t('apiData.correlation.description')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {shared && shared.items.length > 0 && (
            <Button tone="outline" onClick={handleExportSharedCsv}>
              <Download size={16} aria-hidden="true" />
              {t('apiData.indicators.exportCsv')}
            </Button>
          )}
          <Link className="btn primary" to="/intelligence/graph">
            <Network size={16} aria-hidden="true" />
            {t('shell.graph')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiData.correlation.computedOnReadNotice')}</Alert>
      <SectionTabs items={INTEL_TABS} />

      <Card className="shell-panel stack">
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="api-corr-min">{t('apiData.correlation.minComplaints')}</label>
            <select
              id="api-corr-min"
              value={minComplaints}
              onChange={(e) => setMinComplaints(Number(e.target.value))}
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}+</option>
              ))}
            </select>
          </div>
          {tab === 'shared' && (
            <div className="field">
              <label htmlFor="api-corr-type">{t('apiData.indicators.colType')}</label>
              <select
                id="api-corr-type"
                value={indicatorType}
                onChange={(e) => setIndicatorType(e.target.value)}
              >
                <option value="">{t('apiData.indicators.allTypes')}</option>
                {BACKEND_INDICATOR_TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
          )}
          <div className="row" style={{ gap: '0.4rem' }}>
            <Button
              tone={tab === 'shared' ? 'primary' : 'outline'}
              onClick={() => setTab('shared')}
            >
              {t('apiData.correlation.tabShared', { count: shared?.totalCorrelations ?? 0 })}
            </Button>
            <Button
              tone={tab === 'clusters' ? 'primary' : 'outline'}
              onClick={() => setTab('clusters')}
            >
              {t('apiData.correlation.tabClusters', { count: clusters?.totalClusters ?? 0 })}
            </Button>
          </div>
        </div>

        {loading && <LoadingSpinner />}
        {!loading && errorKey && (
          <div className="stack">
            <Alert tone="error">{t(errorKey)}</Alert>
            <div>
              <Button tone="outline" onClick={reload}>
                {t('retry')}
              </Button>
            </div>
          </div>
        )}

        {!loading && !errorKey && tab === 'shared' && shared && (
          shared.items.length === 0 ? (
            <Alert tone="info">{t('apiData.correlation.emptyShared')}</Alert>
          ) : (
            <div className="table-wrap" role="region" aria-label={t('apiData.correlation.sharedHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.indicators.colType')}</th>
                    <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                    <th scope="col">{t('apiData.indicators.colDistinctComplaints')}</th>
                    <th scope="col">{t('apiData.correlation.linkedComplaints')}</th>
                    <th scope="col">{t('apiData.correlation.colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shared.items.map((item) => (
                    <tr key={item.key}>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: 'var(--warning)' }}>
                          {item.indicatorType}
                        </span>
                      </td>
                      <td className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                        <Link to={`/intelligence/indicators/${encodeURIComponent(item.key)}`}>
                          {item.displayValue}
                        </Link>
                      </td>
                      <td>{item.complaintCount}</td>
                      <td>
                        <div className="row" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
                          {item.complaints.map((c) => (
                            <Link key={c.complaintId} to={`/complaints/${c.complaintId}`}>
                              {c.complaintRef}
                            </Link>
                          ))}
                        </div>
                      </td>
                      <td>{item.reviewStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {!loading && !errorKey && tab === 'clusters' && clusters && (
          clusters.items.length === 0 ? (
            <Alert tone="info">{t('apiData.correlation.emptyClusters')}</Alert>
          ) : (
            <div className="table-wrap" role="region" aria-label={t('apiData.correlation.clustersHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.correlation.colClusterId')}</th>
                    <th scope="col">{t('apiData.indicators.colDistinctComplaints')}</th>
                    <th scope="col">{t('apiData.correlation.colSharedIndicators')}</th>
                    <th scope="col">{t('apiData.correlation.colStatus')}</th>
                    <th scope="col">{t('apiData.complaints.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {clusters.items.map((cluster) => (
                    <tr key={cluster.clusterId}>
                      <td className="conn-mono">
                        <Link to={`/intelligence/correlation/${encodeURIComponent(cluster.clusterId)}`}>
                          {cluster.clusterId}
                        </Link>
                      </td>
                      <td>{cluster.complaintCount}</td>
                      <td>{cluster.sharedIndicatorCount}</td>
                      <td>{cluster.reviewStatus}</td>
                      <td>
                        <Link
                          className="btn outline"
                          to={`/intelligence/correlation/${encodeURIComponent(cluster.clusterId)}`}
                        >
                          {t('apiData.complaints.viewDetails')}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </Card>
    </div>
  )
}
