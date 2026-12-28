import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Background,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiAgents, apiInvestigations } from '../../../services'
import {
  isTerminalInvestigationStatus,
  type ApiInvestigation,
} from '../../../services/http/mappers/investigations'
import {
  computeAgentProgress,
  mergeWorkflowWithExecutions,
  type ApiAgentExecution,
} from '../../../services/http/mappers/agents'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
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

export function ConnectedAgentMonitorPage() {
  const { t, i18n } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const officerKey = useAuth((s) => s.officer?.id ?? '')
  const paramUid = searchParams.get('id') ?? ''

  const { data: recentPage } = useApiQuery(
    'agent-monitor-recent',
    (signal) => apiInvestigations.list({ skip: 0, limit: 25, order: 'desc', signal }),
  )

  const selectedUid = paramUid || (recentPage?.items[0]?.id ?? '')
  const scopeKey = `${officerKey}\0${selectedUid}`

  const [snapshot, setSnapshot] = useState<{
    scopeKey: string
    investigation: ApiInvestigation
    executions: ApiAgentExecution[]
  } | null>(null)
  const [errorState, setErrorState] = useState<{
    scopeKey: string
    key: string
  } | null>(null)
  const [staleWarning, setStaleWarning] = useState(false)
  const [pollTick, setPollTick] = useState(0)
  const inFlightRef = useRef(false)

  const fetchMonitor = useCallback(
    async (signal: AbortSignal, isBackground: boolean) => {
      if (!selectedUid || inFlightRef.current) return
      inFlightRef.current = true
      try {
        const [inv, execs] = await Promise.all([
          apiInvestigations.get(selectedUid, signal),
          apiAgents.list(selectedUid, signal),
        ])
        if (signal.aborted) return
        setSnapshot({ scopeKey, investigation: inv, executions: execs })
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
    [selectedUid, scopeKey],
  )

  useEffect(() => {
    if (!selectedUid) return
    const controller = new AbortController()
    const id = window.setTimeout(() => {
      void fetchMonitor(controller.signal, false)
    }, 0)
    return () => {
      window.clearTimeout(id)
      controller.abort()
    }
  }, [selectedUid, scopeKey, pollTick, fetchMonitor])

  const currentSnapshot = snapshot?.scopeKey === scopeKey ? snapshot : null
  const currentError = errorState?.scopeKey === scopeKey ? errorState.key : null
  const investigation = currentSnapshot?.investigation ?? null

  useEffect(() => {
    if (!investigation || isTerminalInvestigationStatus(investigation.status)) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      const controller = new AbortController()
      void fetchMonitor(controller.signal, true)
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [investigation, fetchMonitor])

  const steps = useMemo(
    () => mergeWorkflowWithExecutions(currentSnapshot?.executions ?? []),
    [currentSnapshot],
  )
  const progress = useMemo(() => computeAgentProgress(steps), [steps])

  const graphLayout = useMemo(() => {
    const nodes: Node[] = steps.map((step, idx) => ({
      id: step.spec.id,
      position: { x: (idx % 5) * 190 + 20, y: Math.floor(idx / 5) * 110 + 30 },
      data: {
        label: `${step.spec.order}. ${step.spec.id} — ${t('apiInvestigations.agentStatuses.' + step.state)}`,
      },
    }))
    const edges: Edge[] = steps.slice(0, -1).map((step, idx) => ({
      id: `${step.spec.id}->${steps[idx + 1].spec.id}`,
      source: step.spec.id,
      target: steps[idx + 1].spec.id,
    }))
    return { nodes, edges }
  }, [steps, t])

  const loading = Boolean(selectedUid) && !currentSnapshot && !currentError

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.agents')}
        description={t('apiInvestigations.monitorDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/investigations">
            {t('apiInvestigations.backToList')}
          </Link>
          {selectedUid && (
            <Button tone="outline" disabled={loading} onClick={() => setPollTick((n) => n + 1)}>
              <RefreshCw size={16} aria-hidden="true" />
              {t('complaints.refresh')}
            </Button>
          )}
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiInvestigations.monitorHonestyNotice')}</Alert>
      {staleWarning && <Alert tone="warning">{t('apiInvestigations.stalePollingNotice')}</Alert>}

      <Card className="shell-panel stack">
        <div className="field">
          <label htmlFor="api-monitor-select">{t('apiInvestigations.selectInvestigation')}</label>
          <select
            id="api-monitor-select"
            value={selectedUid}
            onChange={(e) => {
              const next = e.target.value
              if (next) setSearchParams({ id: next })
            }}
          >
            {(!recentPage || recentPage.items.length === 0) && (
              <option value="">{t('apiInvestigations.emptyState')}</option>
            )}
            {recentPage?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id.slice(0, 12)}… — #{item.complaintId} ({t('apiInvestigations.statuses.' + item.status)})
              </option>
            ))}
          </select>
        </div>

        {!selectedUid && <Alert tone="info">{t('apiInvestigations.emptyState')}</Alert>}
        {loading && <LoadingSpinner />}
        {!loading && currentError && <Alert tone="error">{t(currentError)}</Alert>}

        {!loading && !currentError && investigation && (
          <>
            <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="conn-badge" style={{ ['--tone' as string]: statusTone(investigation.status) }}>
                {t('apiInvestigations.statuses.' + investigation.status)}
              </span>
              <Link className="btn outline" to={`/investigations/${encodeURIComponent(investigation.id)}`}>
                {t('apiData.complaints.viewDetails')}
              </Link>
            </div>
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

            <div
              style={{ width: '100%', height: '300px', border: '1px solid var(--border)', borderRadius: '0.5rem' }}
              role="region"
              aria-label={t('apiInvestigations.workflowCanvasLabel')}
            >
              <ReactFlow
                nodes={graphLayout.nodes}
                edges={graphLayout.edges}
                fitView
                nodesDraggable={false}
                nodesConnectable={false}
              >
                <Background />
                <Controls showInteractive={false} />
              </ReactFlow>
            </div>

            <div className="table-wrap" role="region" aria-label={t('apiInvestigations.agentStepsHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colOrder')}</th>
                    <th scope="col">{t('apiInvestigations.colAgent')}</th>
                    <th scope="col">{t('apiInvestigations.colConditional')}</th>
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
                        {step.spec.conditional
                          ? t('apiInvestigations.conditionalYes')
                          : t('apiInvestigations.conditionalNo')}
                      </td>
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
          </>
        )}
      </Card>
    </div>
  )
}
