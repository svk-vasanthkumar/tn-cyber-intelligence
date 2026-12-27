import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Download, Network } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { ClusterDetail } from '../../../types/domain/models'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import { useAuth } from '../../../store/auth'
import { usePermission } from '../../../hooks/usePermission'
import { Button } from '../../../components/ui/Controls'
import { PageHeader, Tabs } from '../../../components/ui/Navigation'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { Toast } from '../../../components/ui/Overlays'
import {
  categoryLabel,
  formatIstDateTime,
  formatNumber,
  indicatorTypeLabel,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'
import { downloadRelationshipsCsv } from '../utils/export'
import '../../../styles/intelligence.css'

export function ClusterDetailPage() {
  const { clusterId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const canInvestigate = usePermission('investigate')
  const revision = useSyncExternalStore(subscribe, getRevision)

  const [detail, setDetail] = useState<ClusterDetail | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void services.correlation.detail(clusterId).then(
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
  }, [clusterId, revision])

  const indicatorLabelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of detail?.indicators ?? []) {
      map.set(item.indicator.id, item.indicator.normalized)
    }
    return map
  }, [detail])

  const complaintRefById = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of detail?.complaints ?? []) {
      map.set(c.id, c.reference)
    }
    return map
  }, [detail])

  if (loading && !detail) {
    return (
      <div className="intel-root">
        <PageHeader title={t('intelligence.correlation.clusterDetailTitle')} />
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
              ? t('intelligence.correlation.notFoundTitle')
              : t('intelligence.correlation.clusterDetailTitle')
          }
        />
        <Card className="intel-panel">
          <ErrorState title={notFound ? '404' : t('failed')}>
            <p>
              {notFound
                ? t('intelligence.correlation.notFoundBody')
                : error
                  ? t(error.translationKey)
                  : t('mock.errors.not_found')}
            </p>
            <Link className="btn primary" to="/intelligence/correlation">
              {t('intelligence.correlation.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const ov = detail.overview

  async function handleExport() {
    if (!detail) return
    downloadRelationshipsCsv(
      detail.overview.cluster.id,
      detail.directRelationships,
      detail.indirectRelationships,
      indicatorLabelById,
    )
    if (officer) {
      await services.correlation
        .logExport(
          'relationships_csv',
          detail.directRelationships.length + detail.indirectRelationships.length,
          { officerId: officer.id },
        )
        .catch(() => undefined)
    }
    setToast(t('intelligence.correlation.exportRelationships'))
  }

  const overviewPanel = (
    <Card className="intel-panel">
      {ov.hasHighFrequencyIndicator && (
        <Alert tone="warning">
          {t('intelligence.highFrequencyBadge')} —{' '}
          {t('intelligence.prototypeBanner')}
        </Alert>
      )}
      <dl className="intel-meta-grid">
        <div className="intel-meta-item">
          <dt>{t('intelligence.correlation.columns.cluster')}</dt>
          <dd className="intel-mono">{ov.cluster.id}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.correlation.columns.complaints')}</dt>
          <dd>{formatNumber(ov.complaintCount, i18n.language)}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.correlation.columns.indicators')}</dt>
          <dd>{formatNumber(ov.sharedIndicatorCount, i18n.language)}</dd>
        </div>
        <div className="intel-meta-item">
          <dt>{t('intelligence.correlation.columns.districts')}</dt>
          <dd>{ov.districts.join(', ') || '—'}</dd>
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
          <dt>{t('intelligence.correlation.columns.updated')}</dt>
          <dd>
            {ov.lastSeenAt
              ? formatIstDateTime(ov.lastSeenAt, i18n.language)
              : '—'}
          </dd>
        </div>
      </dl>
    </Card>
  )

  const complaintsPanel = (
    <Card className="intel-panel">
      <div
        className="table-wrap"
        role="region"
        aria-label={t('intelligence.correlation.tabs.complaints')}
        tabIndex={0}
      >
        <table className="intel-table">
          <thead>
            <tr>
              <th scope="col">{t('complaints.columns.reference')}</th>
              <th scope="col">{t('complaints.columns.district')}</th>
              <th scope="col">{t('complaints.columns.category')}</th>
              <th scope="col">{t('complaints.columns.status')}</th>
              <th scope="col">{t('complaints.columns.createdAt')}</th>
            </tr>
          </thead>
          <tbody>
            {detail.complaints.map((complaint) => (
              <tr key={complaint.id}>
                <td className="intel-mono">
                  <Link to={`/complaints/${encodeURIComponent(complaint.id)}`}>
                    {complaint.reference}
                  </Link>
                </td>
                <td>{complaint.district}</td>
                <td>{categoryLabel(complaint.category ?? 'unclassified', t)}</td>
                <td>
                  <span
                    className="intel-badge"
                    style={{ ['--tone' as string]: statusTone(complaint.status) }}
                  >
                    {statusLabel(complaint.status, t)}
                  </span>
                </td>
                <td>{formatIstDateTime(complaint.createdAt, i18n.language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )

  const indicatorsPanel = (
    <Card className="intel-panel">
      <small>{t('intelligence.defangNotice')}</small>
      <div
        className="table-wrap"
        role="region"
        aria-label={t('intelligence.correlation.tabs.indicators')}
        tabIndex={0}
      >
        <table className="intel-table">
          <thead>
            <tr>
              <th scope="col">{t('intelligence.indicators.columns.type')}</th>
              <th scope="col">{t('intelligence.indicators.columns.value')}</th>
              <th scope="col" className="intel-num">
                {t('intelligence.indicators.columns.complaints')}
              </th>
              <th scope="col">{t('intelligence.indicators.columns.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {detail.indicators.map((item) => (
              <tr key={item.indicator.id}>
                <td>
                  <span className="intel-badge">
                    {indicatorTypeLabel(item.indicator.type, t)}
                  </span>
                </td>
                <td>
                  <span className="intel-defanged">
                    {defangIndicator(item.indicator.normalized)}
                  </span>
                </td>
                <td className="intel-num">
                  {formatNumber(item.complaintCount, i18n.language)}
                </td>
                <td>
                  <Link
                    to={`/intelligence/indicators/${encodeURIComponent(item.indicator.id)}`}
                  >
                    {t('complaints.viewDetails')}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )

  const relationshipsPanel = (
    <div className="intel-root">
      <Card className="intel-panel">
        <div className="intel-panel-head">
          <h3>
            {t('intelligence.correlation.directLabel')} (
            {detail.directRelationships.length})
          </h3>
          <Button tone="outline" onClick={() => void handleExport()}>
            <Download aria-hidden="true" />
            {t('intelligence.correlation.exportRelationships')}
          </Button>
        </div>
        <p>{t('intelligence.correlation.directExplanation')}</p>
        {detail.directRelationships.length === 0 ? (
          <EmptyState title={t('intelligence.correlation.noDirect')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('intelligence.correlation.directLabel')}
            tabIndex={0}
          >
            <table className="intel-table">
              <thead>
                <tr>
                  <th scope="col">{t('intelligence.graph.sourceRecord')}</th>
                  <th scope="col">{t('intelligence.graph.targetRecord')}</th>
                  <th scope="col">
                    {t('intelligence.correlation.columns.indicators')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.directRelationships.map((rel) => (
                  <tr key={`${rel.sourceComplaintId}-${rel.targetComplaintId}`}>
                    <td className="intel-mono">
                      <Link
                        to={`/complaints/${encodeURIComponent(rel.sourceComplaintId)}`}
                      >
                        {rel.sourceReference}
                      </Link>
                    </td>
                    <td className="intel-mono">
                      <Link
                        to={`/complaints/${encodeURIComponent(rel.targetComplaintId)}`}
                      >
                        {rel.targetReference}
                      </Link>
                    </td>
                    <td>
                      <div className="intel-chips">
                        {rel.supportingIndicatorIds.map((indId) => (
                          <span key={indId} className="intel-defanged">
                            {defangIndicator(
                              indicatorLabelById.get(indId) ?? indId,
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="intel-panel">
        <div className="intel-panel-head">
          <h3>
            {t('intelligence.correlation.indirectLabel')} (
            {detail.indirectRelationships.length})
          </h3>
        </div>
        {detail.indirectRelationships.length === 0 ? (
          <EmptyState title={t('intelligence.correlation.noIndirect')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('intelligence.correlation.indirectLabel')}
            tabIndex={0}
          >
            <table className="intel-table">
              <thead>
                <tr>
                  <th scope="col">{t('intelligence.graph.sourceRecord')}</th>
                  <th scope="col">{t('intelligence.graph.targetRecord')}</th>
                  <th scope="col">{t('intelligence.graph.explanation')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.indirectRelationships.map((rel) => (
                  <tr key={`ind-${rel.sourceComplaintId}-${rel.targetComplaintId}`}>
                    <td className="intel-mono">
                      <Link
                        to={`/complaints/${encodeURIComponent(rel.sourceComplaintId)}`}
                      >
                        {rel.sourceReference}
                      </Link>
                    </td>
                    <td className="intel-mono">
                      <Link
                        to={`/complaints/${encodeURIComponent(rel.targetComplaintId)}`}
                      >
                        {rel.targetReference}
                      </Link>
                    </td>
                    <td className="intel-wrap">
                      {t('intelligence.correlation.indirectExplanation', {
                        via: rel.viaComplaintIds
                          .map((cid) => complaintRefById.get(cid) ?? cid)
                          .join(' → '),
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )

  const investigationsPanel = (
    <Card className="intel-panel">
      {detail.investigations.length === 0 ? (
        <EmptyState title={t('complaints.detail.noInvestigations')} />
      ) : (
        <div
          className="table-wrap"
          role="region"
          aria-label={t('intelligence.correlation.tabs.investigations')}
          tabIndex={0}
        >
          <table className="intel-table">
            <thead>
              <tr>
                <th scope="col">{t('dashboard.tables.investigation')}</th>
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

  return (
    <div className="intel-root">
      <div className="intel-header">
        <div className="intel-header-text">
          <PageHeader
            title={ov.cluster.id}
            description={`${ov.complaintCount} ${t('intelligence.correlation.columns.complaints')} · ${ov.sharedIndicatorCount} ${t('intelligence.correlation.columns.indicators')}`}
          />
        </div>
        <div className="intel-header-actions">
          <Link className="btn outline" to="/intelligence/correlation">
            <ArrowLeft aria-hidden="true" />
            {t('intelligence.correlation.backToList')}
          </Link>
          {canInvestigate && (
            <Link
              className="btn outline"
              to={`/investigations/new?source=cluster&id=${encodeURIComponent(ov.cluster.id)}`}
            >
              {t('investigations.createAction')}
            </Link>
          )}
          <Link
            className="btn primary"
            to={`/intelligence/graph?scope=cluster&id=${encodeURIComponent(ov.cluster.id)}`}
          >
            <Network aria-hidden="true" />
            {t('intelligence.correlation.openGraph')}
          </Link>
        </div>
      </div>

      <Alert tone="info">{t('intelligence.prototypeBanner')}</Alert>

      <Tabs
        label={t('intelligence.correlation.clusterDetailTitle')}
        items={[
          { label: t('intelligence.correlation.tabs.overview'), panel: overviewPanel },
          {
            label: `${t('intelligence.correlation.tabs.complaints')} (${detail.complaints.length})`,
            panel: complaintsPanel,
          },
          {
            label: `${t('intelligence.correlation.tabs.indicators')} (${detail.indicators.length})`,
            panel: indicatorsPanel,
          },
          {
            label: `${t('intelligence.correlation.tabs.relationships')} (${detail.directRelationships.length + detail.indirectRelationships.length})`,
            panel: relationshipsPanel,
          },
          {
            label: `${t('intelligence.correlation.tabs.investigations')} (${detail.investigations.length})`,
            panel: investigationsPanel,
          },
        ]}
      />

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
