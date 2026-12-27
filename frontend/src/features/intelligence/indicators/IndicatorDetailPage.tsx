import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Network } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { IndicatorDetail } from '../../../types/domain/models'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import { usePermission } from '../../../hooks/usePermission'
import { PageHeader, Tabs } from '../../../components/ui/Navigation'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { DashboardActivityList } from '../../dashboard/components/DashboardActivityList'
import {
  categoryLabel,
  formatIstDateTime,
  formatNumber,
  formatScope,
  indicatorTypeLabel,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'
import '../../../styles/intelligence.css'

export function IndicatorDetailPage() {
  const { indicatorId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const isAdmin = usePermission('administer')
  const revision = useSyncExternalStore(subscribe, getRevision)

  const navState = location.state as { listQuery?: string } | null
  const backPath = navState?.listQuery
    ? `/intelligence/indicators?${navState.listQuery}`
    : '/intelligence/indicators'

  const [detail, setDetail] = useState<IndicatorDetail | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.indicators.detail(indicatorId).then(
      (data) => {
        if (cancelled) return
        setDetail(data)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setDetail(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [indicatorId, revision])

  if (loading && !detail) {
    return (
      <div className="intel-root">
        <PageHeader title={t('intelligence.indicators.detailTitle')} />
        <Card className="intel-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !detail) {
    const notFound = error?.status === 404
    return (
      <div className="intel-root">
        <PageHeader
          title={
            notFound
              ? t('intelligence.indicators.notFoundTitle')
              : t('intelligence.indicators.detailTitle')
          }
        />
        <Card className="intel-panel">
          <ErrorState title={notFound ? '404' : t('failed')}>
            <p>
              {notFound
                ? t('intelligence.indicators.notFoundBody')
                : error
                  ? t(error.translationKey)
                  : t('mock.errors.not_found')}
            </p>
            <Link className="btn primary" to={backPath}>
              {t('intelligence.indicators.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const ov = detail.overview
  const defanged = defangIndicator(ov.indicator.normalized)

  const overviewPanel = (
    <Card className="intel-panel">
      {ov.isHighFrequency && (
        <Alert tone="warning">
          {t('intelligence.highFrequencyWarning', {
            count: ov.complaintCount,
          })}
        </Alert>
      )}
      <dl className="intel-meta-grid">
        <div className="intel-meta-item">
          <dt>ID</dt>
          <dd className="intel-mono">{ov.indicator.id}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.type')}</dt>
          <dd>{indicatorTypeLabel(ov.indicator.type, t)}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.value')}</dt>
          <dd>
            <span className="intel-defanged">{defanged}</span>
          </dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.complaints')}</dt>
          <dd>{formatNumber(ov.complaintCount, i18n.language)}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.occurrences')}</dt>
          <dd>{formatNumber(ov.occurrenceCount, i18n.language)}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.firstSeen')}</dt>
          <dd>
            {ov.firstSeenAt
              ? formatIstDateTime(ov.firstSeenAt, i18n.language)
              : '—'}
          </dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.columns.lastSeen')}</dt>
          <dd>
            {ov.lastSeenAt
              ? formatIstDateTime(ov.lastSeenAt, i18n.language)
              : '—'}
          </dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.indicators.filters.sharing')}</dt>
          <dd>
            {ov.isShared
              ? t('intelligence.sharedBadge', { count: ov.complaintCount })
              : t('intelligence.singleBadge')}
          </dd>
        </div>
      </dl>
      <small>{t('intelligence.indicators.semanticsNote')}</small>
    </Card>
  )

  const occurrencesPanel = (
    <Card className="intel-panel">
      <div
        className="table-wrap"
        role="region"
        aria-label={t('intelligence.indicators.tabs.occurrences')}
        tabIndex={0}
      >
        <table className="intel-table">
          <thead>
            <tr>
              <th scope="col">{t('complaints.columns.reference')}</th>
              <th scope="col">{t('complaints.columns.district')}</th>
              <th scope="col">{t('complaints.columns.category')}</th>
              <th scope="col">{t('intelligence.indicators.columns.value')}</th>
              <th scope="col">{t('complaints.columns.createdAt')}</th>
            </tr>
          </thead>
          <tbody>
            {detail.occurrences.map(({ occurrence, complaint }) => (
              <tr key={occurrence.id}>
                <td className="intel-mono">
                  <Link to={`/complaints/${encodeURIComponent(complaint.id)}`}>
                    {complaint.reference}
                  </Link>
                </td>
                <td>{complaint.district}</td>
                <td>{categoryLabel(complaint.category ?? 'unclassified', t)}</td>
                <td>
                  <span className="intel-defanged">
                    {defangIndicator(occurrence.value)}
                  </span>
                </td>
                <td>{formatIstDateTime(occurrence.createdAt, i18n.language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )

  const correlationsPanel = (
    <Card className="intel-panel">
      {detail.clusters.length === 0 ? (
        <EmptyState title={t('intelligence.indicators.noClusters')} />
      ) : (
        <div
          className="table-wrap"
          role="region"
          aria-label={t('intelligence.indicators.tabs.correlations')}
          tabIndex={0}
        >
          <table className="intel-table">
            <thead>
              <tr>
                <th scope="col">{t('intelligence.correlation.columns.cluster')}</th>
                <th scope="col" className="intel-num">
                  {t('intelligence.correlation.columns.complaints')}
                </th>
                <th scope="col" className="intel-num">
                  {t('intelligence.correlation.columns.indicators')}
                </th>
                <th scope="col">{t('intelligence.correlation.columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.clusters.map((cluster) => (
                <tr key={cluster.id}>
                  <td className="intel-mono">
                    <Link
                      to={`/intelligence/correlation/${encodeURIComponent(cluster.id)}`}
                    >
                      {cluster.id}
                    </Link>
                  </td>
                  <td className="intel-num">{cluster.complaintIds.length}</td>
                  <td className="intel-num">{cluster.indicatorIds.length}</td>
                  <td>
                    <div className="intel-link-row">
                      <Link
                        to={`/intelligence/correlation/${encodeURIComponent(cluster.id)}`}
                      >
                        {t('complaints.viewDetails')}
                      </Link>
                      <Link
                        to={`/intelligence/graph?scope=cluster&id=${encodeURIComponent(cluster.id)}`}
                      >
                        {t('intelligence.correlation.openGraph')}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )

  const investigationsPanel = (
    <Card className="intel-panel">
      {detail.investigations.length === 0 ? (
        <EmptyState title={t('intelligence.indicators.noInvestigations')} />
      ) : (
        <div
          className="table-wrap"
          role="region"
          aria-label={t('intelligence.indicators.tabs.investigations')}
          tabIndex={0}
        >
          <table className="intel-table">
            <thead>
              <tr>
                <th scope="col">{t('dashboard.tables.investigation')}</th>
                <th scope="col">{t('dashboard.tables.scope')}</th>
                <th scope="col">{t('dashboard.tables.status')}</th>
                <th scope="col">{t('dashboard.tables.time')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.investigations.map((inv) => (
                <tr key={inv.id}>
                  <td className="intel-mono">
                    <Link to={`/investigations/${encodeURIComponent(inv.id)}`}>
                      {inv.id}
                    </Link>
                  </td>
                  <td className="intel-mono">{formatScope(inv.scope)}</td>
                  <td>
                    <span
                      className="intel-badge"
                      style={{ ['--tone' as string]: statusTone(inv.status) }}
                    >
                      {statusLabel(inv.status, t)}
                    </span>
                  </td>
                  <td>{formatIstDateTime(inv.updatedAt, i18n.language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )

  const activityPanel = (
    <Card className="intel-panel">
      <DashboardActivityList
        events={detail.activity}
        showActor={isAdmin}
        emptyTitle={t('intelligence.indicators.noActivity')}
      />
    </Card>
  )

  return (
    <div className="intel-root">
      <div className="intel-header">
        <div className="intel-header-text">
          <PageHeader
            title={t('intelligence.indicators.detailTitle')}
            description={`${indicatorTypeLabel(ov.indicator.type, t)} · ${defanged}`}
          />
        </div>
        <div className="intel-header-actions">
          <Link className="btn outline" to={backPath}>
            <ArrowLeft aria-hidden="true" />
            {t('intelligence.indicators.backToList')}
          </Link>
          <Link
            className="btn primary"
            to={`/intelligence/graph?scope=indicator&id=${encodeURIComponent(ov.indicator.id)}`}
          >
            <Network aria-hidden="true" />
            {t('intelligence.indicators.openGraph')}
          </Link>
        </div>
      </div>

      <Alert tone="info">
        {t('intelligence.prototypeBanner')} {t('intelligence.defangNotice')}
      </Alert>

      <Tabs
        label={t('intelligence.indicators.detailTitle')}
        items={[
          { label: t('intelligence.indicators.tabs.overview'), panel: overviewPanel },
          {
            label: `${t('intelligence.indicators.tabs.occurrences')} (${detail.occurrences.length})`,
            panel: occurrencesPanel,
          },
          {
            label: `${t('intelligence.indicators.tabs.correlations')} (${detail.clusters.length})`,
            panel: correlationsPanel,
          },
          {
            label: `${t('intelligence.indicators.tabs.investigations')} (${detail.investigations.length})`,
            panel: investigationsPanel,
          },
          { label: t('intelligence.indicators.tabs.activity'), panel: activityPanel },
        ]}
      />
    </div>
  )
}
