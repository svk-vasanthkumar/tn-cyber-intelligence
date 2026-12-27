import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Edit3 } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { ComplaintDetail } from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { usePermission } from '../../hooks/usePermission'
import { PageHeader, Tabs } from '../../components/ui/Navigation'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui/Display'
import { Toast } from '../../components/ui/Overlays'
import { DashboardActivityList } from '../dashboard/components/DashboardActivityList'
import {
  categoryLabel,
  formatIstDateTime,
  formatScope,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import { ComplaintIndicatorPanel } from './components/ComplaintIndicatorPanel'
import '../../styles/complaints.css'

export function ComplaintDetailPage() {
  const { complaintId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const officer = useAuth((state) => state.officer)
  const canMutate = usePermission('investigate')
  const isAdmin = usePermission('administer')
  const revision = useSyncExternalStore(subscribe, getRevision)

  const navState = location.state as
    | { listQuery?: string; toast?: string }
    | null
  const backPath = navState?.listQuery
    ? `/complaints?${navState.listQuery}`
    : '/complaints'

  const [detail, setDetail] = useState<ComplaintDetail | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState(navState?.toast ?? '')

  useEffect(() => {
    let cancelled = false
    void services.complaints.detail(complaintId).then(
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
  }, [complaintId, revision])

  if (loading && !detail) {
    return (
      <div className="cmp-root">
        <PageHeader title={t('complaints.complaintDetails')} />
        <Card className="cmp-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !detail) {
    const notFound = error?.status === 404
    return (
      <div className="cmp-root">
        <PageHeader
          title={
            notFound
              ? t('complaints.detail.notFoundTitle')
              : t('complaints.complaintDetails')
          }
        />
        <Card className="cmp-panel">
          <ErrorState title={notFound ? '404' : t('failed')}>
            <p>
              {notFound
                ? t('complaints.detail.notFoundBody')
                : error
                  ? t(error.translationKey)
                  : t('mock.errors.not_found')}
            </p>
            <Link className="btn primary" to={backPath}>
              {t('complaints.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const c = detail.complaint
  const editLocked =
    detail.editBlockedReason === 'completed_investigation' ||
    detail.editBlockedReason === 'reviewed_evidence'

  const overviewPanel = (
    <Card className="cmp-panel">
      <dl className="cmp-meta-grid">
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaId')}</dt>
          <dd className="cmp-mono">{c.id}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaReference')}</dt>
          <dd className="cmp-mono">{c.reference}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaStatus')}</dt>
          <dd>
            <span
              className="cmp-badge"
              style={{ ['--tone' as string]: statusTone(c.status) }}
            >
              {statusLabel(c.status, t)}
            </span>
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaCreated')}</dt>
          <dd>{formatIstDateTime(c.createdAt, i18n.language)}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaDistrict')}</dt>
          <dd>{c.district}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaCategory')}</dt>
          <dd>{categoryLabel(c.category ?? 'unclassified', t)}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaSource')}</dt>
          <dd>{t('complaints.sources.' + c.source)}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.detail.metaLanguage')}</dt>
          <dd>{t('complaints.languages.' + c.language)}</dd>
        </div>
      </dl>

      {detail.editBlockedReason === 'completed_investigation' && (
        <Alert tone="warning">{t('complaints.form.editBlockedCompleted')}</Alert>
      )}
      {detail.editBlockedReason === 'reviewed_evidence' && (
        <Alert tone="warning">{t('complaints.form.editBlockedReviewed')}</Alert>
      )}
      {detail.editBlockedReason === 'linked_records' && (
        <Alert tone="info">{t('complaints.form.narrativeLockedNote')}</Alert>
      )}
    </Card>
  )

  const narrativePanel = (
    <Card className="cmp-panel">
      <Alert tone="info">{t('complaints.detail.narrativeNotice')}</Alert>
      <div className="cmp-narrative-box" lang={c.language === 'ta' ? 'ta' : 'en'}>
        {c.description}
      </div>
    </Card>
  )

  const indicatorsPanel = (
    <ComplaintIndicatorPanel
      indicators={detail.indicators}
      complaintStatus={c.status}
      canExtract={canMutate}
      onExtract={async () => {
        if (!officer) throw new ServiceError('unauthorised')
        const result = await services.complaints.extract(c.id, {
          officerId: officer.id,
        })
        setToast(
          result.totalDetected === 0
            ? t('complaints.extraction.zeroDetected')
            : t('complaints.extraction.resultSummary', {
                detected: result.totalDetected,
                saved: result.newlySaved,
                existing: result.duplicates,
              }),
        )
        return result
      }}
    />
  )

  const relatedPanel = (
    <div className="cmp-root">
      <Alert tone="info">{t('complaints.detail.placeholderLinksNote')}</Alert>
      <Card className="cmp-panel">
        <div className="cmp-panel-head">
          <h3>{t('complaints.detail.linkedClusters')}</h3>
          <Link to="/intelligence/correlation">{t('shell.clusters')}</Link>
        </div>
        {detail.clusters.length === 0 ? (
          <EmptyState title={t('complaints.detail.noClusters')} />
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="cmp-table">
              <thead>
                <tr>
                  <th scope="col">{t('dashboard.tables.cluster')}</th>
                  <th scope="col" className="cmp-num">
                    {t('dashboard.tables.complaints')}
                  </th>
                  <th scope="col" className="cmp-num">
                    {t('dashboard.tables.sharedIndicators')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.clusters.map((cluster) => (
                  <tr key={cluster.id}>
                    <td className="cmp-mono">
                      <Link
                        to={`/intelligence/correlation/${encodeURIComponent(cluster.id)}`}
                      >
                        {cluster.id}
                      </Link>
                    </td>
                    <td className="cmp-num">{cluster.complaintIds.length}</td>
                    <td className="cmp-num">{cluster.indicatorIds.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="cmp-panel">
        <div className="cmp-panel-head">
          <h3>{t('complaints.detail.linkedInvestigations')}</h3>
          <Link to="/investigations">{t('shell.investigations')}</Link>
        </div>
        {detail.investigations.length === 0 ? (
          <EmptyState title={t('complaints.detail.noInvestigations')} />
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="cmp-table">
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
                    <td className="cmp-mono">
                      <Link to={`/investigations/${encodeURIComponent(inv.id)}`}>
                        {inv.id}
                      </Link>
                    </td>
                    <td className="cmp-mono">{formatScope(inv.scope)}</td>
                    <td>
                      <span
                        className="cmp-badge"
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

      <Card className="cmp-panel">
        <div className="cmp-panel-head">
          <h3>{t('complaints.detail.linkedEvidence')}</h3>
          <Link to="/evidence">{t('shell.evidence')}</Link>
        </div>
        {detail.evidence.length === 0 ? (
          <EmptyState title={t('complaints.detail.noEvidence')} />
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="cmp-table">
              <thead>
                <tr>
                  <th scope="col">{t('dashboard.tables.evidence')}</th>
                  <th scope="col">{t('dashboard.tables.investigation')}</th>
                  <th scope="col">{t('dashboard.tables.integrity')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.evidence.map((ev) => (
                  <tr key={ev.id}>
                    <td className="cmp-mono">{ev.id}</td>
                    <td className="cmp-mono">{ev.investigationId}</td>
                    <td>
                      <span
                        className="cmp-badge"
                        style={{ ['--tone' as string]: statusTone(ev.integrity) }}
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
    </div>
  )

  const activityPanel = (
    <Card className="cmp-panel">
      <DashboardActivityList
        events={detail.activity}
        showActor={isAdmin}
        emptyTitle={t('complaints.detail.noActivity')}
      />
    </Card>
  )

  return (
    <div className="cmp-root">
      <div className="cmp-header">
        <div className="cmp-header-text">
          <PageHeader
            title={c.reference}
            description={`${c.district} · ${categoryLabel(c.category ?? 'unclassified', t)}`}
          />
        </div>
        <div className="cmp-header-actions">
          <Link className="btn outline" to={backPath}>
            <ArrowLeft aria-hidden="true" />
            {t('complaints.backToList')}
          </Link>
          <Link
            className="btn outline"
            to={`/intelligence/graph?scope=complaint&id=${encodeURIComponent(c.id)}`}
          >
            {t('intelligence.correlation.openGraph')}
          </Link>
          {canMutate && (
            <Link
              className="btn outline"
              to={`/investigations/new?source=complaint&id=${encodeURIComponent(c.id)}`}
            >
              {t('investigations.createAction')}
            </Link>
          )}
          {canMutate && !editLocked && (
            <Link
              className="btn primary"
              to={`/complaints/${encodeURIComponent(c.id)}/edit`}
              state={{ listQuery: navState?.listQuery }}
            >
              <Edit3 aria-hidden="true" />
              {t('complaints.edit')}
            </Link>
          )}
        </div>
      </div>

      <Alert tone="info">{t('complaints.prototypeBanner')}</Alert>

      <Tabs
        label={t('complaints.complaintDetails')}
        items={[
          { label: t('complaints.detail.tabs.overview'), panel: overviewPanel },
          { label: t('complaints.detail.tabs.narrative'), panel: narrativePanel },
          {
            label: `${t('complaints.detail.tabs.indicators')} (${detail.indicators.length})`,
            panel: indicatorsPanel,
          },
          {
            label: `${t('complaints.detail.tabs.related')} (${detail.clusters.length + detail.investigations.length})`,
            panel: relatedPanel,
          },
          { label: t('complaints.detail.tabs.activity'), panel: activityPanel },
        ]}
      />

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
