import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { RefreshCw, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  apiAgents,
  apiCorrelation,
  apiEvidence,
  apiInvestigationResults,
  apiInvestigations,
} from '../../../services'
import {
  isCancellableInvestigationStatus,
  isTerminalInvestigationStatus,
  type ApiInvestigation,
} from '../../../services/http/mappers/investigations'
import {
  computeAgentProgress,
  mergeWorkflowWithExecutions,
  type ApiAgentExecution,
} from '../../../services/http/mappers/agents'
import type { ApiInvestigationResultsSummary } from '../../../services/http/mappers/investigationResults'
import type { ApiEvidenceMetadata } from '../../../services/http/mappers/evidence'
import type { ApiCorrelationResult } from '../../../services/http/mappers/correlation'
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey, canMutateApiData } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader, Tabs } from '../../../components/ui/Navigation'
import { GuidedWorkflow, type WorkflowStage } from '../../../components/common/GuidedWorkflow'
import '../../../styles/connection.css'

const POLL_INTERVAL_MS = 2500

function statusTone(status: string): string {
  switch (status) {
    case 'completed':
    case 'approved':
      return 'var(--success)'
    case 'partial':
    case 'queued':
    case 'pending':
    case 'returned':
      return 'var(--warning)'
    case 'running':
      return 'var(--info)'
    case 'failed':
    case 'timeout':
    case 'cancelled':
      return 'var(--error)'
    default:
      return 'var(--muted)'
  }
}

function humanize(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function ConnectedInvestigationDetailPage() {
  const { t, i18n } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()
  const officer = useAuth((s) => s.officer)
  const officerKey = officer?.id ?? ''
  const canMutate = canMutateApiData(officer?.role)
  const canReview = officer?.role === 'administrator' || officer?.role === 'reviewer'
  const scopeKey = `${officerKey}\0${uid}`

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string
    investigation: ApiInvestigation
    executions: ApiAgentExecution[]
    results: ApiInvestigationResultsSummary | null
    evidence: ApiEvidenceMetadata[]
    related: ApiCorrelationResult | null
  } | null>(null)
  const [errorState, setErrorState] = useState<{ scopeKey: string; key: string } | null>(null)
  const [staleWarning, setStaleWarning] = useState(false)
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [pollTick, setPollTick] = useState(0)
  const inFlightRef = useRef(false)

  const fetchAll = useCallback(
    async (signal: AbortSignal, isBackground: boolean) => {
      if (!uid || inFlightRef.current) return
      inFlightRef.current = true
      try {
        const [inv, execs] = await Promise.all([
          apiInvestigations.get(uid, signal),
          apiAgents.list(uid, signal),
        ])
        let results: ApiInvestigationResultsSummary | null = null
        let evidence: ApiEvidenceMetadata[] = []
        let related: ApiCorrelationResult | null = null
        if (inv.status === 'completed' || inv.status === 'partial') {
          const [resOutcome, evOutcome, relOutcome] = await Promise.all([
            apiInvestigationResults.get(uid, signal).catch(() => null),
            apiEvidence.list(uid, signal).catch(() => []),
            apiCorrelation.sharedIndicators({ minComplaints: 2, signal }).catch(() => null),
          ])
          results = resOutcome
          evidence = evOutcome
          related = relOutcome
        }
        if (signal.aborted) return
        setSnapshot({ scopeKey, investigation: inv, executions: execs, results, evidence, related })
        setErrorState(null)
        setStaleWarning(false)
      } catch (err) {
        if (signal.aborted) return
        if (isBackground) setStaleWarning(true)
        else setErrorState({ scopeKey, key: apiErrorTranslationKey(err) })
      } finally {
        inFlightRef.current = false
      }
    },
    [uid, scopeKey],
  )

  useEffect(() => {
    if (!uid) return
    const controller = new AbortController()
    const id = window.setTimeout(() => {
      void fetchAll(controller.signal, false)
    }, 0)
    return () => {
      window.clearTimeout(id)
      controller.abort()
    }
  }, [uid, scopeKey, pollTick, fetchAll])

  const currentSnapshot = snapshot?.scopeKey === scopeKey ? snapshot : null
  const currentError = errorState?.scopeKey === scopeKey ? errorState.key : null
  const investigation = currentSnapshot?.investigation ?? null

  useEffect(() => {
    if (!investigation || isTerminalInvestigationStatus(investigation.status)) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      const controller = new AbortController()
      void fetchAll(controller.signal, true)
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [investigation, fetchAll])

  const steps = useMemo(
    () => mergeWorkflowWithExecutions(currentSnapshot?.executions ?? []),
    [currentSnapshot],
  )
  const progress = useMemo(() => computeAgentProgress(steps), [steps])

  const relatedForCase = useMemo(() => {
    if (!currentSnapshot?.related || !investigation) return []
    return currentSnapshot.related.items.filter((item) =>
      item.complaints.some((c) => c.complaintId === investigation.complaintId),
    )
  }, [currentSnapshot, investigation])

  const handleCancel = useCallback(async () => {
    if (!uid || !canMutate || cancelling) return
    setCancelling(true)
    setCancelError(null)
    try {
      await apiInvestigations.cancel(uid)
      setCancelConfirmOpen(false)
      setPollTick((n) => n + 1)
    } catch (err) {
      setCancelError(apiErrorTranslationKey(err))
    } finally {
      setCancelling(false)
    }
  }, [uid, canMutate, cancelling])

  const loading = Boolean(uid) && !currentSnapshot && !currentError
  const canCancel =
    canMutate &&
    investigation !== null &&
    isCancellableInvestigationStatus(investigation.status)

  const finished =
    investigation?.status === 'completed' || investigation?.status === 'partial'
  const running =
    investigation?.status === 'running' || investigation?.status === 'queued'
  const failed =
    investigation?.status === 'failed' || investigation?.status === 'cancelled'
  const reviewed =
    investigation?.reviewStatus === 'approved' ||
    investigation?.reviewStatus === 'returned'

  const workflowStages: WorkflowStage[] = investigation
    ? [
        { id: 'register', state: 'done', to: `/complaints/${investigation.complaintId}` },
        { id: 'extract', state: 'done', to: `/complaints/${investigation.complaintId}` },
        {
          id: 'connections',
          state: relatedForCase.length > 0 ? 'done' : finished ? 'done' : 'pending',
          to: '/intelligence/correlation',
        },
        {
          id: 'investigate',
          state: finished ? 'done' : running ? 'running' : failed ? 'failed' : 'current',
        },
        {
          id: 'findings',
          state: finished ? 'done' : 'pending',
          to: finished ? `/investigations/${encodeURIComponent(uid)}/intelligence` : undefined,
        },
        {
          id: 'review',
          state: reviewed ? 'done' : finished ? 'current' : 'pending',
          to: canReview ? `/reviews/${encodeURIComponent(uid)}` : undefined,
        },
        {
          id: 'report',
          state: reviewed ? 'current' : 'pending',
          to: finished ? `/reports/${encodeURIComponent(uid)}` : undefined,
        },
      ]
    : []

  const nextAction =
    investigation && finished
      ? reviewed
        ? { label: t('apiReports.openReport'), to: `/reports/${encodeURIComponent(uid)}` }
        : canReview
          ? { label: t('apiReviews.openReview'), to: `/reviews/${encodeURIComponent(uid)}` }
          : { label: t('apiReports.openReport'), to: `/reports/${encodeURIComponent(uid)}` }
      : undefined

  return (
    <div className="stack">
      <PageHeader
        title={
          investigation
            ? `${t('apiInvestigations.caseLabel')} ${investigation.id.slice(0, 8)}`
            : t('investigations.detailTitle')
        }
        description={t('invSimple.detailSubtitle')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/investigations">
            {t('apiInvestigations.backToList')}
          </Link>
          <Button tone="outline" disabled={loading} onClick={() => setPollTick((n) => n + 1)}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {canCancel && (
            <Button tone="outline" disabled={cancelling} onClick={() => setCancelConfirmOpen(true)}>
              <XCircle size={16} aria-hidden="true" />
              {t('apiInvestigations.cancelAction')}
            </Button>
          )}
        </div>
      </PageHeader>

      {staleWarning && <Alert tone="warning">{t('apiInvestigations.stalePollingNotice')}</Alert>}
      {cancelError && <Alert tone="error">{t(cancelError)}</Alert>}
      {cancelConfirmOpen && (
        <Card className="shell-panel stack">
          <Alert tone="warning">{t('apiInvestigations.cancelConfirmNotice')}</Alert>
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button tone="danger" disabled={cancelling} onClick={() => void handleCancel()}>
              {cancelling ? t('apiInvestigations.cancelling') : t('apiInvestigations.confirmCancel')}
            </Button>
            <Button tone="outline" onClick={() => setCancelConfirmOpen(false)}>
              {t('cancel')}
            </Button>
          </div>
        </Card>
      )}

      {loading && <LoadingSpinner />}
      {!loading && currentError && <Alert tone="error">{t(currentError)}</Alert>}

      {!loading && !currentError && investigation && currentSnapshot && (
        <>
          <GuidedWorkflow stages={workflowStages} nextAction={nextAction} />

          <Card className="shell-panel">
            <Tabs
              label={t('invSimple.tabsLabel')}
              items={[
                {
                  label: t('invSimple.tabs.overview'),
                  panel: (
                    <div className="stack">
                      <Alert tone="info">{t('invSimple.aiAdvisoryNotice')}</Alert>
                      <dl className="inv-risk-grid">
                        <div className="inv-risk-card">
                          <dt>{t('apiInvestigations.colStatus')}</dt>
                          <dd>
                            <span
                              className="conn-badge"
                              style={{ ['--tone' as string]: statusTone(investigation.status) }}
                            >
                              {t('apiInvestigations.statuses.' + investigation.status)}
                            </span>
                          </dd>
                        </div>
                        <div className="inv-risk-card">
                          <dt>{t('apiInvestigations.colReviewStatus')}</dt>
                          <dd>
                            <span
                              className="conn-badge"
                              style={{ ['--tone' as string]: statusTone(investigation.reviewStatus) }}
                            >
                              {humanize(investigation.reviewStatus)}
                            </span>
                          </dd>
                        </div>
                        <div className="inv-risk-card">
                          <dt>{t('invSimple.overallPriority')}</dt>
                          <dd>
                            {currentSnapshot.results?.riskScore !== null &&
                            currentSnapshot.results?.riskScore !== undefined
                              ? `${currentSnapshot.results.riskScore} (${humanize(currentSnapshot.results.riskLevel ?? 'Unknown')})`
                              : '—'}
                          </dd>
                        </div>
                        <div className="inv-risk-card">
                          <dt>{t('invSimple.evidenceSaved')}</dt>
                          <dd>{currentSnapshot.evidence.length}</dd>
                        </div>
                      </dl>

                      <dl className="conn-kv">
                        <div>
                          <dt>{t('apiData.indicators.colComplaint')}</dt>
                          <dd>
                            <Link to={`/complaints/${investigation.complaintId}`}>
                              {t('dashSimple.complaintNum', { id: investigation.complaintId })}
                            </Link>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('apiData.complaints.colCreated')}</dt>
                          <dd>{formatIstDateTime(investigation.createdAt, i18n.language)}</dd>
                        </div>
                        <div>
                          <dt>{t('apiInvestigations.colUpdated')}</dt>
                          <dd>{formatIstDateTime(investigation.updatedAt, i18n.language)}</dd>
                        </div>
                      </dl>

                      {currentSnapshot.results?.context?.summary && (
                        <div className="stack" style={{ gap: '0.35rem' }}>
                          <h3>{t('invSimple.caseSummaryHeading')}</h3>
                          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--ink)' }}>
                            {currentSnapshot.results.context.summary}
                          </p>
                        </div>
                      )}

                      {currentSnapshot.results?.failedAgents && currentSnapshot.results.failedAgents.length > 0 && (
                        <Alert tone="warning">
                          {t('invSimple.partialWarning')}
                        </Alert>
                      )}
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.related'),
                  panel: (
                    <div className="stack">
                      <p>{t('invSimple.relatedDesc')}</p>
                      {relatedForCase.length === 0 ? (
                        <Alert tone="info">{t('invSimple.noRelated')}</Alert>
                      ) : (
                        <div className="table-wrap" role="region" aria-label={t('invSimple.tabs.related')} tabIndex={0}>
                          <table>
                            <thead>
                              <tr>
                                <th scope="col">{t('apiData.indicators.colType')}</th>
                                <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                                <th scope="col">{t('apiData.correlation.linkedComplaints')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {relatedForCase.map((item) => (
                                <tr key={item.key}>
                                  <td>{humanize(item.indicatorType)}</td>
                                  <td className="conn-mono">{item.displayValue}</td>
                                  <td>
                                    <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                                      {item.complaints.map((c) => (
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
                      )}
                      <div>
                        <Link className="btn outline" to="/intelligence/correlation">
                          {t('dashSimple.actions.relatedComplaints')}
                        </Link>
                      </div>
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.website'),
                  panel: (
                    <div className="stack">
                      <p>{t('invSimple.websiteDesc')}</p>
                      <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                        <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/intelligence/website`}>
                          {t('invSimple.openWebsiteFindings')}
                        </Link>
                        <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/intelligence/domain`}>
                          {t('invSimple.openInfraFindings')}
                        </Link>
                        <Link className="btn outline" to={`/investigations/website-intel?complaintId=${investigation.complaintId}`}>
                          {t('v3.nav.websiteIntel')}
                        </Link>
                      </div>
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.payment'),
                  panel: (
                    <div className="stack">
                      <p>{t('invSimple.paymentDesc')}</p>
                      {currentSnapshot.results?.paymentRiskPct !== null &&
                      currentSnapshot.results?.paymentRiskPct !== undefined ? (
                        <dl className="inv-risk-grid">
                          <div className="inv-risk-card">
                            <dt>{t('invSimple.paymentRiskLabel')}</dt>
                            <dd>{currentSnapshot.results.paymentRiskPct}%</dd>
                          </div>
                          <div className="inv-risk-card">
                            <dt>{t('invSimple.redFlagsLabel')}</dt>
                            <dd>{currentSnapshot.results.paymentRedFlagCount ?? 0}</dd>
                          </div>
                        </dl>
                      ) : (
                        <Alert tone="info">{t('invSimple.noPaymentFindings')}</Alert>
                      )}
                      <div>
                        <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/intelligence/payment`}>
                          {t('invSimple.openPaymentFindings')}
                        </Link>
                      </div>
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.risk'),
                  panel: (
                    <div className="stack">
                      <Alert tone="info">{t('invSimple.distinctRiskNote')}</Alert>
                      <dl className="inv-risk-grid">
                        <div className="inv-risk-card">
                          <dt>{t('invSimple.overallPriority')}</dt>
                          <dd>
                            {currentSnapshot.results?.riskScore !== null &&
                            currentSnapshot.results?.riskScore !== undefined
                              ? `${currentSnapshot.results.riskScore} (${humanize(currentSnapshot.results.riskLevel ?? 'Unknown')})`
                              : '—'}
                          </dd>
                        </div>
                        <div className="inv-risk-card">
                          <dt>{t('invSimple.paymentRiskLabel')}</dt>
                          <dd>
                            {currentSnapshot.results?.paymentRiskPct !== null &&
                            currentSnapshot.results?.paymentRiskPct !== undefined
                              ? `${currentSnapshot.results.paymentRiskPct}%`
                              : '—'}
                          </dd>
                        </div>
                        <div className="inv-risk-card">
                          <dt>{t('invSimple.aiAnalysisMode')}</dt>
                          <dd style={{ fontSize: '1rem' }}>
                            {t('apiInvestigations.aiModes.' + (currentSnapshot.results?.context?.mode ?? 'unreported'))}
                          </dd>
                        </div>
                      </dl>
                      <div>
                        <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/risk`}>
                          {t('invSimple.openRiskDetails')}
                        </Link>
                      </div>
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.evidence'),
                  panel: (
                    <div className="stack">
                      {currentSnapshot.evidence.length === 0 ? (
                        <Alert tone="info">{t('apiEvidence.emptyState')}</Alert>
                      ) : (
                        <div className="table-wrap" role="region" aria-label={t('invSimple.tabs.evidence')} tabIndex={0}>
                          <table>
                            <thead>
                              <tr>
                                <th scope="col">{t('apiEvidence.colKind')}</th>
                                <th scope="col">{t('apiEvidence.colSource')}</th>
                                <th scope="col">{t('apiEvidence.colSize')}</th>
                                <th scope="col">{t('apiData.complaints.colCreated')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {currentSnapshot.evidence.map((ev) => (
                                <tr key={ev.id}>
                                  <td>
                                    <Link to={`/evidence/${ev.id}?caseId=${encodeURIComponent(uid)}`}>
                                      {humanize(ev.kind)}
                                    </Link>
                                  </td>
                                  <td style={{ overflowWrap: 'anywhere' }}>{ev.source}</td>
                                  <td>{ev.size} B</td>
                                  <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div>
                        <Link className="btn outline" to={`/evidence?caseId=${encodeURIComponent(uid)}`}>
                          {t('invSimple.openEvidenceRepo')}
                        </Link>
                      </div>
                    </div>
                  ),
                },
                {
                  label: t('invSimple.tabs.activity'),
                  panel: (
                    <div className="stack">
                      <p>
                        {t('apiInvestigations.progressSummary', {
                          terminal: progress.terminalCount,
                          total: progress.totalSpecSteps,
                          completed: progress.completedCount,
                          failed: progress.failedCount + progress.timeoutCount,
                          unreported: progress.notReportedCount,
                        })}
                      </p>
                      <details className="adv-details">
                        <summary>{t('invSimple.advancedDetails')}</summary>
                        <div className="stack">
                          <dl className="conn-kv">
                            <div>
                              <dt>{t('apiInvestigations.colUid')}</dt>
                              <dd className="conn-mono">{investigation.id}</dd>
                            </div>
                            <div>
                              <dt>{t('apiInvestigations.aiModelLabel')}</dt>
                              <dd className="conn-mono">{currentSnapshot.results?.context?.model ?? '—'}</dd>
                            </div>
                            <div>
                              <dt>{t('apiInvestigations.aiDurationLabel')}</dt>
                              <dd>
                                {currentSnapshot.results?.context?.inferenceMs !== null &&
                                currentSnapshot.results?.context?.inferenceMs !== undefined
                                  ? `${currentSnapshot.results.context.inferenceMs} ms`
                                  : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt>{t('apiInvestigations.aiFallbackReasonLabel')}</dt>
                              <dd className="conn-mono">{currentSnapshot.results?.context?.fallbackReason ?? '—'}</dd>
                            </div>
                          </dl>
                          <div className="table-wrap" role="region" aria-label={t('invSimple.progressSteps')} tabIndex={0}>
                            <table>
                              <thead>
                                <tr>
                                  <th scope="col">{t('apiInvestigations.colOrder')}</th>
                                  <th scope="col">{t('invSimple.stageName')}</th>
                                  <th scope="col">{t('apiInvestigations.colStatus')}</th>
                                  <th scope="col">{t('apiInvestigations.colDuration')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {steps.map((step) => (
                                  <tr key={step.spec.id}>
                                    <td>{step.spec.order}</td>
                                    <td>{humanize(step.spec.id)}</td>
                                    <td>
                                      <span className="conn-badge" style={{ ['--tone' as string]: statusTone(step.state) }}>
                                        {t('apiInvestigations.agentStatuses.' + step.state)}
                                      </span>
                                    </td>
                                    <td>
                                      {step.execution && step.execution.elapsedMs !== null
                                        ? `${step.execution.elapsedMs} ms`
                                        : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div>
                            <Link className="btn outline" to={`/investigations/agents?id=${encodeURIComponent(uid)}`}>
                              {t('invSimple.openProgressMonitor')}
                            </Link>
                          </div>
                        </div>
                      </details>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  )
}
