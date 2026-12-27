import { useEffect, useState, useSyncExternalStore } from 'react'
import { Activity, ArrowLeft, Play, XCircle } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type {
  ExecutionScenario,
  InvestigationDetail,
  InvestigationIntelligenceOverview,
} from '../../types/domain/models'
import { defangIndicator } from '../../services/mock/complaintValidation'
import { resolveExecutionScenario } from '../../services/mock/workflowDefinition'
import { allows } from '../../services/mock/permissions'
import { useAuth } from '../../store/auth'
import { Button } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  RiskBadge,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader, Tabs } from '../../components/ui/Navigation'
import { Toast } from '../../components/ui/Overlays'
import {
  categoryLabel,
  formatIstDateTime,
  formatNumber,
  indicatorTypeLabel,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import { CancelInvestigationDialog } from './components/CancelInvestigationDialog'
import { StartExecutionDialog } from './agents/StartExecutionDialog'
import { ReviewSubmissionDialog } from '../reviews/components/ReviewSubmissionDialog'
import {
  canOfficerSubmitReview,
  resolveReviewState,
} from '../../services/mock/reviews/eligibility'
import '../../styles/investigations.css'

export function InvestigationDetailPage() {
  const { investigationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)

  const navState = location.state as { listQuery?: string } | null
  const backPath = navState?.listQuery
    ? `/investigations?${navState.listQuery}`
    : '/investigations'

  const [detail, setDetail] = useState<InvestigationDetail | null>(null)
  const [intelOverview, setIntelOverview] =
    useState<InvestigationIntelligenceOverview | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [startOpen, setStartOpen] = useState(false)
  const [submitReviewOpen, setSubmitReviewOpen] = useState(false)
  const [defaultScenario, setDefaultScenario] =
    useState<ExecutionScenario>('normal')
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      services.investigations.detail(investigationId),
      services.intelligence.overview(investigationId).catch(() => null),
    ]).then(
      ([data, overview]) => {
        if (cancelled) return
        setDetail(data)
        setIntelOverview(overview)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setDetail(null)
        setIntelOverview(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [investigationId, revision])

  if (loading && !detail) {
    return (
      <div className="inv-root">
        <PageHeader title={t('investigations.detailTitle')} />
        <Card className="inv-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !detail) {
    const notFound = error?.status === 404
    return (
      <div className="inv-root">
        <PageHeader
          title={
            notFound
              ? t('investigations.notFoundTitle')
              : t('investigations.detailTitle')
          }
        />
        <Card className="inv-panel">
          <ErrorState title={notFound ? '404' : t('failed')}>
            <p>
              {notFound
                ? t('investigations.notFoundBody')
                : error
                  ? t(error.translationKey)
                  : t('mock.errors.not_found')}
            </p>
            <Link className="btn primary" to={backPath}>
              {t('investigations.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const ov = detail.overview
  const inv = ov.investigation
  const monitorUrl = `/investigations/agents?investigationId=${encodeURIComponent(inv.id)}`
  const canStart =
    Boolean(officer) &&
    allows(officer!.role, 'investigate') &&
    (inv.investigatorId === officer!.id ||
      allows(officer!.role, 'administer')) &&
    inv.status === 'queued' &&
    detail.executions.length === 0
  const reviewState = resolveReviewState(inv, detail.review)
  const canSubmitReview =
    Boolean(officer) && canOfficerSubmitReview(inv, officer!, reviewState)
  const graphUrl =
    inv.scope.kind === 'complaint'
      ? `/intelligence/graph?scope=complaint&id=${encodeURIComponent(inv.scope.complaintId)}`
      : `/intelligence/graph?scope=cluster&id=${encodeURIComponent(inv.scope.clusterId)}`

  const overviewPanel = (
    <Card className="inv-panel">
      <dl className="inv-meta-grid">
        <div className="inv-meta-item">
          <dt>{t('investigations.detail.executionStatus')}</dt>
          <dd>
            <span
              className="inv-badge"
              style={{ ['--tone' as string]: statusTone(inv.status) }}
            >
              {statusLabel(inv.status, t)}
            </span>
          </dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.detail.riskStatus')}</dt>
          <dd>
            {detail.risk ? (
              <RiskBadge risk={detail.risk.level} />
            ) : (
              t('investigations.notAssessed')
            )}
          </dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.detail.reviewStatus')}</dt>
          <dd>
            {detail.review
              ? statusLabel(detail.review.decision, t)
              : t('investigations.detail.reviewNone')}
          </dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.detail.reportStatus')}</dt>
          <dd>
            {detail.report
              ? t('investigations.detail.reportAvailable')
              : t('investigations.detail.reportNone')}
          </dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.columns.owner')}</dt>
          <dd>{ov.ownerName}</dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.columns.sourceType')}</dt>
          <dd>
            {t(
              inv.scope.kind === 'complaint'
                ? 'investigations.filters.complaint'
                : 'investigations.filters.cluster',
            )}
          </dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.columns.sourceRef')}</dt>
          <dd className="inv-mono">{ov.sourceReference}</dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.columns.createdAt')}</dt>
          <dd>{formatIstDateTime(inv.createdAt, i18n.language)}</dd>
        </div>
        <div className="inv-meta-item">
          <dt>{t('investigations.columns.updatedAt')}</dt>
          <dd>{formatIstDateTime(inv.updatedAt, i18n.language)}</dd>
        </div>
        {inv.priority && (
          <div className="inv-meta-item">
            <dt>{t('investigations.wizard.priorityLabel')}</dt>
            <dd>{t('investigations.priorities.' + inv.priority)}</dd>
          </div>
        )}
      </dl>

      {inv.objective && (
        <div>
          <h3>{t('investigations.wizard.objectiveLabel')}</h3>
          <p>{inv.objective}</p>
        </div>
      )}

      {inv.cancellationReason && (
        <Alert tone="warning">
          {t('investigations.cancelReason')}: {inv.cancellationReason}
        </Alert>
      )}

      <small>{t('investigations.detail.deferredNote')}</small>
    </Card>
  )

  const sourcePanel = (
    <div className="inv-root">
      {inv.scopeSnapshot &&
        inv.scopeSnapshot.indicatorIds.length !== detail.currentIndicatorCount && (
          <Alert tone="info">
            {t('investigations.detail.snapshotDiffNote', {
              captured: inv.scopeSnapshot.indicatorIds.length,
              current: detail.currentIndicatorCount,
            })}
          </Alert>
        )}

      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('shell.complaints')}</h3>
          <Link to={graphUrl}>{t('intelligence.correlation.openGraph')}</Link>
        </div>
        {detail.complaints.length === 0 ? (
          <EmptyState title={t('noResults')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.complaints')}
            tabIndex={0}
          >
            <table className="inv-table">
              <thead>
                <tr>
                  <th scope="col">{t('complaints.columns.reference')}</th>
                  <th scope="col">{t('complaints.columns.district')}</th>
                  <th scope="col">{t('complaints.columns.category')}</th>
                  <th scope="col">{t('complaints.columns.status')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.complaints.map((c) => (
                  <tr key={c.id}>
                    <td className="inv-mono">
                      <Link to={`/complaints/${encodeURIComponent(c.id)}`}>
                        {c.reference}
                      </Link>
                    </td>
                    <td>{c.district}</td>
                    <td>{categoryLabel(c.category ?? 'unclassified', t)}</td>
                    <td>
                      <span
                        className="inv-badge"
                        style={{ ['--tone' as string]: statusTone(c.status) }}
                      >
                        {statusLabel(c.status, t)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="inv-panel">
        <h3>{t('shell.indicators')}</h3>
        {detail.indicators.length === 0 ? (
          <EmptyState title={t('investigations.wizard.zeroIndicatorsWarning')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.indicators')}
            tabIndex={0}
          >
            <table className="inv-table">
              <thead>
                <tr>
                  <th scope="col">{t('intelligence.indicators.columns.type')}</th>
                  <th scope="col">{t('intelligence.indicators.columns.value')}</th>
                  <th scope="col" className="inv-num">
                    {t('intelligence.indicators.columns.complaints')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.indicators.map((item) => (
                  <tr key={item.indicator.id}>
                    <td>
                      <Link
                        to={`/intelligence/indicators/${encodeURIComponent(item.indicator.id)}`}
                      >
                        {indicatorTypeLabel(item.indicator.type, t)}
                      </Link>
                    </td>
                    <td>
                      <span className="inv-defanged">
                        {defangIndicator(item.indicator.normalized)}
                      </span>
                    </td>
                    <td className="inv-num">
                      {formatNumber(item.complaintCount, i18n.language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {detail.clusters.length > 0 && (
        <Card className="inv-panel">
          <h3>{t('shell.clusters')}</h3>
          <div className="row">
            {detail.clusters.map((cluster) => (
              <Link
                key={cluster.id}
                className="btn outline"
                to={`/intelligence/correlation/${encodeURIComponent(cluster.id)}`}
              >
                {cluster.id}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  )

  const agentsPanel = (
    <Card className="inv-panel">
      {detail.executions.length === 0 ? (
        <EmptyState title={t('investigations.detail.queuedAgentsNote')} />
      ) : (
        <div
          className="table-wrap"
          role="region"
          aria-label={t('investigations.tabs.agents')}
          tabIndex={0}
        >
          <table className="inv-table">
            <thead>
              <tr>
                <th scope="col">Agent</th>
                <th scope="col">{t('investigations.columns.status')}</th>
                <th scope="col" className="inv-num">
                  Attempts
                </th>
                <th scope="col" className="inv-num">
                  Duration
                </th>
                <th scope="col">{t('dashboard.tables.time')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.executions.map((ex) => (
                <tr key={ex.id}>
                  <td className="inv-mono">{ex.agent}</td>
                  <td>
                    <span
                      className="inv-badge"
                      style={{ ['--tone' as string]: statusTone(ex.status) }}
                    >
                      {statusLabel(ex.status, t)}
                    </span>
                    {ex.executionMode === 'fallback' && (
                      <>
                        {' '}
                        <span
                          className="inv-badge"
                          style={{ ['--tone' as string]: 'var(--warning)' }}
                        >
                          {t('agents.fallbackBadge')}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="inv-num">{ex.attempts}</td>
                  <td className="inv-num">
                    {ex.elapsedMs !== null ? `${ex.elapsedMs} ms` : '—'}
                  </td>
                  <td>{formatIstDateTime(ex.startedAt, i18n.language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )

  const findingsPanel = (
    <div className="inv-root">
      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('specialists.overviewTitle')}</h3>
          <Link
            className="btn outline"
            to={`/investigations/${encodeURIComponent(inv.id)}/intelligence`}
          >
            {t('specialists.openOverview')}
          </Link>
        </div>
        {intelOverview && (
          <dl className="inv-meta-grid">
            {(['website', 'domain', 'payment', 'context'] as const).map(
              (agent) => {
                const slot = intelOverview.slots[agent]
                return (
                  <div key={agent} className="inv-meta-item">
                    <dt>{t('agents.names.' + agent)}</dt>
                    <dd>
                      <Link to={slot.route}>
                        {t('specialists.availability.' + slot.availability)}
                      </Link>
                      {slot.observationCount > 0 && (
                        <div>
                          <small>
                            {slot.observationCount}{' '}
                            {t('specialists.observations').toLowerCase()}
                          </small>
                        </div>
                      )}
                    </dd>
                  </div>
                )
              },
            )}
          </dl>
        )}
      </Card>

      <Card className="inv-panel">
        <Alert tone="info">{t('dashboard.preliminaryNotice')}</Alert>
        {detail.findings.length === 0 ? (
          <EmptyState title={t('investigations.detail.noFindings')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('investigations.tabs.findings')}
            tabIndex={0}
          >
            <table className="inv-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">{t('dashboard.tables.summary')}</th>
                  <th scope="col" className="inv-num">
                    {t('dashboard.tables.evidence')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.findings.map((finding) => (
                  <tr key={finding.id}>
                    <td className="inv-mono">{finding.id}</td>
                    <td>{finding.summary}</td>
                    <td className="inv-num">{finding.evidenceIds.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )

  const riskEvidencePanel = (
    <div className="inv-root">
      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('investigations.detail.riskStatus')}</h3>
          <Link
            className="btn outline"
            to={`/investigations/${encodeURIComponent(inv.id)}/risk`}
          >
            {t('riskAssessments.openDetail')}
          </Link>
        </div>
        {!detail.risk ? (
          <EmptyState title={t('investigations.detail.noRisk')} />
        ) : (
          <dl className="inv-meta-grid">
            <div className="inv-meta-item">
              <dt>{t('risk')}</dt>
              <dd>
                <RiskBadge risk={detail.risk.level} />
              </dd>
            </div>
            <div className="inv-meta-item">
              <dt>{t('dashboard.tables.score')}</dt>
              <dd>{formatNumber(detail.risk.score, i18n.language)}</dd>
            </div>
            <div className="inv-meta-item">
              <dt>{t('dashboard.tables.time')}</dt>
              <dd>{formatIstDateTime(detail.risk.createdAt, i18n.language)}</dd>
            </div>
          </dl>
        )}
      </Card>

      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('shell.evidence')}</h3>
          <Link
            className="btn outline"
            to={`/evidence?investigationId=${encodeURIComponent(inv.id)}`}
          >
            {t('evidenceRepo.openEvidence')}
          </Link>
        </div>
        {detail.evidence.length === 0 ? (
          <EmptyState title={t('investigations.detail.noEvidence')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.evidence')}
            tabIndex={0}
          >
            <table className="inv-table">
              <thead>
                <tr>
                  <th scope="col">{t('dashboard.tables.evidence')}</th>
                  <th scope="col">{t('dashboard.tables.integrity')}</th>
                  <th scope="col">{t('dashboard.tables.time')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.evidence.map((ev) => (
                  <tr key={ev.id}>
                    <td className="inv-mono">
                      <Link to={`/evidence/${encodeURIComponent(ev.id)}`}>
                        {ev.id}
                      </Link>
                    </td>
                    <td>
                      <span
                        className="inv-badge"
                        style={{ ['--tone' as string]: statusTone(ev.integrity) }}
                      >
                        {statusLabel(ev.integrity, t)}
                      </span>
                    </td>
                    <td>{formatIstDateTime(ev.collectedAt, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('investigations.detail.reviewStatus')}</h3>
          <div className="row">
            {canSubmitReview && (
              <Button
                tone="primary"
                onClick={() => setSubmitReviewOpen(true)}
              >
                {t('reviewFlow.submitAction')}
              </Button>
            )}
            {officer && allows(officer.role, 'review') && (
              <Link
                className="btn outline"
                to={`/reviews/${encodeURIComponent(inv.id)}`}
              >
                {t('reviewFlow.openDetail')}
              </Link>
            )}
          </div>
        </div>
        {!detail.review ? (
          <EmptyState title={t('reviewFlow.states.' + reviewState)} />
        ) : (
          <p>
            <strong>{statusLabel(detail.review.decision, t)}</strong> ·{' '}
            {formatIstDateTime(detail.review.createdAt, i18n.language)}
          </p>
        )}
      </Card>

      <Card className="inv-panel">
        <div className="inv-panel-head">
          <h3>{t('investigations.detail.reportStatus')}</h3>
          <div className="row">
            {detail.report && (
              <Link
                className="btn outline"
                to={`/reports/${encodeURIComponent(detail.report.id)}`}
              >
                {t('reportFlow.openPreview')}
              </Link>
            )}
            {(inv.status === 'completed' || inv.status === 'partial') &&
              officer &&
              (allows(officer.role, 'investigate') ||
                allows(officer.role, 'review')) && (
                <Link
                  className="btn outline"
                  to={`/reports/generate?investigationId=${encodeURIComponent(inv.id)}`}
                >
                  {t('reportFlow.openGenerate')}
                </Link>
              )}
          </div>
        </div>
        {!detail.report ? (
          <EmptyState title={t('investigations.detail.noReport')} />
        ) : (
          <p>
            <span className="inv-mono">{detail.report.id}</span> ·{' '}
            {detail.report.classification} ·{' '}
            {formatIstDateTime(detail.report.createdAt, i18n.language)}
          </p>
        )}
      </Card>
    </div>
  )

  const timelinePanel = (
    <Card className="inv-panel">
      <ul className="inv-timeline">
        {detail.timeline.map((event) => (
          <li key={event.id} className="inv-timeline-item">
            <div className="inv-timeline-main">
              <strong>{event.label}</strong>
              {event.detail && <small>{event.detail}</small>}
            </div>
            <div className="inv-timeline-meta">
              <span
                className="inv-badge"
                style={{ ['--tone' as string]: statusTone(event.status) }}
              >
                {statusLabel(event.status, t)}
              </span>
              <small>{formatIstDateTime(event.timestamp, i18n.language)}</small>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )

  return (
    <div className="inv-root">
      <div className="inv-header">
        <div className="inv-header-text">
          <PageHeader
            title={inv.id}
            description={
              inv.title
                ? `${inv.title} · ${ov.sourceReference}`
                : `${ov.sourceReference} · ${ov.ownerName}`
            }
          />
        </div>
        <div className="inv-header-actions">
          <Link className="btn outline" to={backPath}>
            <ArrowLeft aria-hidden="true" />
            {t('investigations.backToList')}
          </Link>
          <Link className="btn outline" to={monitorUrl}>
            <Activity aria-hidden="true" />
            {t('agents.openMonitor')}
          </Link>
          {canStart && (
            <Button
              tone="primary"
              onClick={() => {
                void services.agents
                  .monitor(inv.id)
                  .then((snap) => setDefaultScenario(snap.configuredScenario))
                  .catch(() => setDefaultScenario(resolveExecutionScenario('normal')))
                setStartOpen(true)
              }}
            >
              <Play aria-hidden="true" />
              {t('agents.startAction')}
            </Button>
          )}
          {ov.canCancel && (
            <Button tone="danger" onClick={() => setCancelOpen(true)}>
              <XCircle aria-hidden="true" />
              {t('investigations.cancel')}
            </Button>
          )}
        </div>
      </div>

      <Alert tone="info">{t('investigations.prototypeBanner')}</Alert>

      <Tabs
        label={t('investigations.detailTitle')}
        items={[
          { label: t('investigations.tabs.overview'), panel: overviewPanel },
          {
            label: `${t('investigations.tabs.source')} (${detail.complaints.length})`,
            panel: sourcePanel,
          },
          {
            label: `${t('investigations.tabs.agents')} (${detail.executions.length})`,
            panel: agentsPanel,
          },
          {
            label: `${t('investigations.tabs.findings')} (${detail.findings.length})`,
            panel: findingsPanel,
          },
          {
            label: `${t('investigations.tabs.riskEvidence')} (${detail.evidence.length})`,
            panel: riskEvidencePanel,
          },
          { label: t('investigations.tabs.activity'), panel: timelinePanel },
        ]}
      />

      <StartExecutionDialog
        open={startOpen}
        investigationId={inv.id}
        sourceReference={ov.sourceReference}
        ownerName={ov.ownerName}
        complaintCount={detail.complaints.length}
        indicatorCount={detail.indicators.length}
        agentCount={10}
        defaultScenario={defaultScenario}
        onClose={() => setStartOpen(false)}
        onConfirm={async (scenario) => {
          if (!officer) return
          await services.investigations.execute(
            inv.id,
            { officerId: officer.id },
            scenario ? { scenario } : undefined,
          )
          setToast(t('agents.dialog.startedToast'))
          navigate(monitorUrl)
        }}
      />

      <ReviewSubmissionDialog
        open={submitReviewOpen}
        investigationId={inv.id}
        onClose={() => setSubmitReviewOpen(false)}
        onConfirm={async (note) => {
          if (!officer) return
          await services.reviews.submit(inv.id, { officerId: officer.id }, note)
          setToast(t('reviewFlow.submittedToast'))
        }}
      />

      <CancelInvestigationDialog
        open={cancelOpen}
        investigationId={inv.id}
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason) => {
          if (!officer) return
          await services.investigations.cancel(
            inv.id,
            { officerId: officer.id },
            reason,
          )
          setToast(t('investigations.cancelledToast'))
        }}
      />

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
