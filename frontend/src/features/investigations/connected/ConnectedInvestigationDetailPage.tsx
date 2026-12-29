import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Activity, RefreshCw, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  apiAgents,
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
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey, canMutateApiData } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

const POLL_INTERVAL_MS = 2500

function statusTone(status: string): string {
  switch (status) {
    case 'completed':
      return 'var(--success)'
    case 'partial':
    case 'queued':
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

export function ConnectedInvestigationDetailPage() {
  const { t, i18n } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()
  const officer = useAuth((s) => s.officer)
  const officerKey = officer?.id ?? ''
  const canMutate = canMutateApiData(officer?.role)
  const scopeKey = `${officerKey}\0${uid}`

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string
    investigation: ApiInvestigation
    executions: ApiAgentExecution[]
    results: ApiInvestigationResultsSummary | null
    liveEvidenceCount: number | null
  } | null>(null)
  const [errorState, setErrorState] = useState<{
    scopeKey: string
    key: string
  } | null>(null)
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
        let liveEvidenceCount: number | null = null
        if (inv.status === 'completed' || inv.status === 'partial') {
          const [resOutcome, evOutcome] = await Promise.all([
            apiInvestigationResults.get(uid, signal).catch(() => null),
            apiEvidence.list(uid, signal).catch(() => null),
          ])
          results = resOutcome
          liveEvidenceCount = evOutcome ? evOutcome.length : null
        }
        if (signal.aborted) return
        setSnapshot({ scopeKey, investigation: inv, executions: execs, results, liveEvidenceCount })
        setErrorState(null)
        setStaleWarning(false)
      } catch (err) {
        if (signal.aborted) return
        if (isBackground) {
          setStaleWarning(true)
        } else {
          setErrorState({ scopeKey, key: apiErrorTranslationKey(err) })
        }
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

  return (
    <div className="stack">
      <PageHeader
        title={investigation ? `${t('apiInvestigations.caseLabel')} ${investigation.id.slice(0, 12)}` : t('investigations.detailTitle')}
        description={t('apiInvestigations.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/investigations">
            {t('apiInvestigations.backToList')}
          </Link>
          <Button tone="outline" disabled={loading} onClick={() => setPollTick((n) => n + 1)}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {investigation && uid && (
            <>
              <Link className="btn outline" to={`/investigations/agents?id=${encodeURIComponent(uid)}`}>
                <Activity size={16} aria-hidden="true" />
                {t('shell.agents')}
              </Link>
              <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/intelligence`}>
                {t('specialists.overviewTitle')}
              </Link>
              <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/risk`}>
                {t('shell.riskAssessment')}
              </Link>
              <Link className="btn outline" to={`/evidence?caseId=${encodeURIComponent(uid)}`}>
                {t('shell.evidence')}
              </Link>
              {(officer?.role === 'administrator' || officer?.role === 'reviewer') && (
                <Link className="btn outline" to={`/reviews/${encodeURIComponent(uid)}`}>
                  {t('shell.reviews')}
                </Link>
              )}
              {(investigation.status === 'completed' ||
                investigation.status === 'partial') && (
                <Link className="btn outline" to={`/reports/${encodeURIComponent(uid)}`}>
                  {t('apiReports.openReport')}
                </Link>
              )}
            </>
          )}
          {canCancel && (
            <Button tone="outline" disabled={cancelling} onClick={() => setCancelConfirmOpen(true)}>
              <XCircle size={16} aria-hidden="true" />
              {t('apiInvestigations.cancelAction')}
            </Button>
          )}
        </div>
      </PageHeader>

      {staleWarning && (
        <Alert tone="warning">{t('apiInvestigations.stalePollingNotice')}</Alert>
      )}
      {cancelError && <Alert tone="error">{t(cancelError)}</Alert>}
      {cancelConfirmOpen && (
        <Card className="shell-panel stack">
          <Alert tone="warning">{t('apiInvestigations.cancelConfirmNotice')}</Alert>
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button tone="primary" disabled={cancelling} onClick={() => void handleCancel()}>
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

      {!loading && !currentError && investigation && (
        <>
          <Card className="shell-panel stack">
            <h2>{t('apiInvestigations.overviewHeading')}</h2>
            <dl className="conn-kv">
              <div style={{ gridColumn: 'span 2' }}>
                <dt>{t('apiInvestigations.colUid')}</dt>
                <dd className="conn-mono">{investigation.id}</dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colComplaint')}</dt>
                <dd>
                  <Link to={`/complaints/${investigation.complaintId}`}>
                    #{investigation.complaintId}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.colStatus')}</dt>
                <dd>
                  <span className="conn-badge" style={{ ['--tone' as string]: statusTone(investigation.status) }}>
                    {t('apiInvestigations.statuses.' + investigation.status)}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.colReviewStatus')}</dt>
                <dd>{investigation.reviewStatus.charAt(0).toUpperCase() + investigation.reviewStatus.slice(1).replace(/_/g, ' ')}</dd>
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
            <p>
              <small>
                {t('apiInvestigations.progressSummary', {
                  terminal: progress.terminalCount,
                  total: progress.totalSpecSteps,
                  completed: progress.completedCount,
                  failed: progress.failedCount + progress.timeoutCount,
                  unreported: progress.notReportedCount,
                })}
              </small>
            </p>
          </Card>

          {currentSnapshot?.results && (
            <Card className="shell-panel stack">
              <h2>{t('apiInvestigations.resultsHeading')}</h2>
              <Alert tone="info">{t('apiInvestigations.preliminaryResultsNotice')}</Alert>
              <dl className="conn-kv">
                <div>
                  <dt>{t('apiInvestigations.aiModeLabel')}</dt>
                  <dd>
                    <span
                      className="conn-badge"
                      style={{
                        ['--tone' as string]:
                          currentSnapshot.results.context?.mode === 'ollama'
                            ? 'var(--success)'
                            : 'var(--warning)',
                      }}
                    >
                      {t('apiInvestigations.aiModes.' + (currentSnapshot.results.context?.mode ?? 'unreported'))}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.aiModelLabel')}</dt>
                  <dd className="conn-mono">{currentSnapshot.results.context?.model ?? '—'}</dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.aiDurationLabel')}</dt>
                  <dd>
                    {currentSnapshot.results.context?.inferenceMs !== null &&
                    currentSnapshot.results.context?.inferenceMs !== undefined
                      ? `${currentSnapshot.results.context.inferenceMs} ms`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.aiFallbackReasonLabel')}</dt>
                  <dd className="conn-mono">
                    {currentSnapshot.results.context?.fallbackReason ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.riskSummaryLabel')}</dt>
                  <dd>
                    {currentSnapshot.results.riskScore !== null
                      ? `${currentSnapshot.results.riskScore} (${currentSnapshot.results.riskLevel ?? '—'})`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.evidenceCountLabel')}</dt>
                  <dd>
                    {currentSnapshot.liveEvidenceCount ??
                      currentSnapshot.results.evidenceCount ??
                      '—'}
                  </dd>
                </div>
                {currentSnapshot.results.paymentRiskPct !== null && (
                  <div>
                    <dt>{t('v3.payment.riskPctLabel')}</dt>
                    <dd>
                      {currentSnapshot.results.paymentRiskPct}% (
                      {currentSnapshot.results.paymentRedFlagCount ?? 0} flags)
                    </dd>
                  </div>
                )}
              </dl>
              {(currentSnapshot.results.websiteIntelIds.length > 0 ||
                currentSnapshot.results.classificationIds.length > 0) && (
                <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  {currentSnapshot.results.websiteIntelIds.length > 0 && (
                    <Link
                      className="btn outline"
                      to={`/investigations/website-intel?complaintId=${investigation.complaintId}`}
                    >
                      {t('v3.nav.websiteIntel')} ({currentSnapshot.results.websiteIntelIds.length})
                    </Link>
                  )}
                  {currentSnapshot.results.classificationIds.length > 0 && (
                    <Link className="btn outline" to="/reviews/classifications">
                      {t('v3.nav.classifications')} ({currentSnapshot.results.classificationIds.length})
                    </Link>
                  )}
                </div>
              )}
              {currentSnapshot.results.context?.summary && (
                <div className="stack">
                  <h3>{t('apiInvestigations.contextSummaryHeading')}</h3>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {currentSnapshot.results.context.summary}
                  </p>
                </div>
              )}
              {currentSnapshot.results.failedAgents.length > 0 && (
                <Alert tone="warning">
                  {t('apiInvestigations.failedAgentsNotice', {
                    agents: currentSnapshot.results.failedAgents.join(', '),
                  })}
                </Alert>
              )}
            </Card>
          )}

          <Card className="shell-panel stack">
            <h2>{t('apiInvestigations.agentStepsHeading')}</h2>
            <div className="table-wrap" role="region" aria-label={t('apiInvestigations.agentStepsHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colOrder')}</th>
                    <th scope="col">{t('apiInvestigations.colAgent')}</th>
                    <th scope="col">{t('apiInvestigations.colStatus')}</th>
                    <th scope="col">{t('apiInvestigations.colAttempts')}</th>
                    <th scope="col">{t('apiInvestigations.colDuration')}</th>
                    <th scope="col">{t('apiInvestigations.colStarted')}</th>
                  </tr>
                </thead>
                <tbody>
                  {steps.map((step) => (
                    <tr key={step.spec.id}>
                      <td>{step.spec.order}</td>
                      <td className="conn-mono">{step.spec.id}</td>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: statusTone(step.state) }}>
                          {t('apiInvestigations.agentStatuses.' + step.state)}
                        </span>
                      </td>
                      <td>{step.execution ? step.execution.attempts : '—'}</td>
                      <td>
                        {step.execution && step.execution.elapsedMs !== null
                          ? `${step.execution.elapsedMs} ms`
                          : '—'}
                      </td>
                      <td>
                        {step.execution
                          ? formatIstDateTime(step.execution.startedAt, i18n.language)
                          : '—'}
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
