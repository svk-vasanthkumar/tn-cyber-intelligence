import { Link, useParams } from 'react-router-dom'
import { Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiCorrelation } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedClusterDetailPage() {
  const { t } = useTranslation()
  const { clusterId } = useParams<{ clusterId: string }>()

  const { data: cluster, loading, errorKey } = useApiQuery(
    `cluster-detail:${clusterId ?? ''}`,
    (signal) =>
      apiCorrelation.clusters({ minComplaints: 2, signal }).then((res) => {
        const found = res.items.find((item) => item.clusterId === clusterId) ?? null
        return found
      }),
    Boolean(clusterId),
  )

  const visibleError = !clusterId
    ? 'apiData.errors.notFound'
    : errorKey ?? (!loading && !cluster ? 'apiData.errors.notFound' : null)

  return (
    <div className="stack">
      <PageHeader
        title={clusterId ?? t('intelligence.correlation.clusterDetailTitle')}
        description={t('apiData.correlation.clusterDetailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/intelligence/correlation">
            {t('apiData.correlation.backToCorrelation')}
          </Link>
          <Link className="btn primary" to="/intelligence/graph">
            <Network size={16} aria-hidden="true" />
            {t('shell.graph')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="warning">{t('apiData.correlation.computedOnReadNotice')}</Alert>
      {loading && <LoadingSpinner />}
      {!loading && visibleError && <Alert tone="error">{t(visibleError)}</Alert>}

      {!loading && !visibleError && cluster && (
        <>
          <Card className="shell-panel stack">
            <dl className="conn-kv">
              <div>
                <dt>{t('apiData.correlation.colClusterId')}</dt>
                <dd className="conn-mono">{cluster.clusterId}</dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colDistinctComplaints')}</dt>
                <dd>{cluster.complaintCount}</dd>
              </div>
              <div>
                <dt>{t('apiData.correlation.colSharedIndicators')}</dt>
                <dd>{cluster.sharedIndicatorCount}</dd>
              </div>
              <div>
                <dt>{t('apiData.correlation.colStatus')}</dt>
                <dd>
                  <span className="conn-badge" style={{ ['--tone' as string]: 'var(--warning)' }}>
                    {cluster.reviewStatus}
                  </span>
                </dd>
              </div>
            </dl>
            <div className="stack">
              <h2>{t('apiData.correlation.linkedComplaints')}</h2>
              <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                {cluster.complaintIds.map((cid) => (
                  <Link key={cid} className="btn outline" to={`/complaints/${cid}`}>
                    #{cid}
                  </Link>
                ))}
              </div>
            </div>
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiData.correlation.sharedHeading')}</h2>
            <div className="table-wrap" role="region" aria-label={t('apiData.correlation.sharedHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.indicators.colType')}</th>
                    <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                    <th scope="col">{t('apiData.indicators.colDistinctComplaints')}</th>
                    <th scope="col">{t('apiData.correlation.linkedComplaints')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cluster.sharedIndicators.map((ind) => (
                    <tr key={ind.key}>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                          {ind.indicatorType}
                        </span>
                      </td>
                      <td className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                        <Link to={`/intelligence/indicators/${encodeURIComponent(ind.key)}`}>
                          {ind.displayValue}
                        </Link>
                      </td>
                      <td>{ind.complaintCount}</td>
                      <td>
                        <div className="row" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
                          {ind.complaints.map((c) => (
                            <Link key={c.complaintId} to={`/complaints/${c.complaintId}`}>
                              {c.complaintRef}
                            </Link>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
