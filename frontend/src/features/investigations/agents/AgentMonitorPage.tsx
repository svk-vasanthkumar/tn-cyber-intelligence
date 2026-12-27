import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../../services'
import type { AgentName, ExecutionScenario } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { usePermission } from '../../../hooks/usePermission'
import { Button, Select } from '../../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { PageHeader, Tabs } from '../../../components/ui/Navigation'
import { Toast } from '../../../components/ui/Overlays'
import {
  formatIstDateTime,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'
import { CancelInvestigationDialog } from '../components/CancelInvestigationDialog'
import { AgentDetailPanel } from './AgentDetailPanel'
import { AgentExecutionPipeline } from './AgentExecutionPipeline'
import { AgentWorkflowGraph } from './AgentWorkflowGraph'
import { ExecutionSummary } from './ExecutionSummary'
import { ExecutionTimeline } from './ExecutionTimeline'
import { StartExecutionDialog } from './StartExecutionDialog'
import { useExecutionMonitor } from './hooks/useExecutionMonitor'
import '../../../styles/agents.css'

export function AgentMonitorPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const canInvestigate = usePermission('investigate')
  const [searchParams, setSearchParams] = useSearchParams()
  const queryId = searchParams.get('investigationId') ?? ''

  const { list, snapshot, effectiveId, error, loading, refresh } =
    useExecutionMonitor(queryId)

  const [selectedAgent, setSelectedAgent] = useState<AgentName>('complaint')
  const [startOpen, setStartOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const isRunning = snapshot?.investigation.status === 'running'
  useEffect(() => {
    if (!isRunning) return
    const interval = setInterval(() => setNowMs(Date.now()), 500)
    return () => clearInterval(interval)
  }, [isRunning])

  const activeExec = snapshot?.executions.find(
    (row) => row.agent === selectedAgent,
  )

  const elapsedMs = snapshot?.investigation.executionRun
    ? Math.max(
        0,
        (snapshot.investigation.executionRun.completedAt
          ? Date.parse(snapshot.investigation.executionRun.completedAt)
          : nowMs) - Date.parse(snapshot.investigation.executionRun.startedAt),
      )
    : null

  return (
    <div className="agt-root">
      <div className="agt-header">
        <div className="agt-header-text">
          <PageHeader
            title={t('shell.agents')}
            description={t('shell.agentsDescription')}
          />
        </div>
        <div className="agt-header-actions">
          <Button tone="outline" disabled={loading} onClick={refresh}>
            <RefreshCw
              className={loading ? 'spin' : undefined}
              aria-hidden="true"
            />
            {t('agents.refresh')}
          </Button>
          {snapshot && (
            <Link
              className="btn outline"
              to={`/investigations/${encodeURIComponent(snapshot.investigation.id)}`}
            >
              <ArrowLeft aria-hidden="true" />
              {t('agents.backToInvestigation')}
            </Link>
          )}
          {snapshot?.canStart && (
            <Button tone="primary" onClick={() => setStartOpen(true)}>
              <Play aria-hidden="true" />
              {t('agents.startAction')}
            </Button>
          )}
          {snapshot?.canCancel && (
            <Button tone="danger" onClick={() => setCancelOpen(true)}>
              <XCircle aria-hidden="true" />
              {t('investigations.cancel')}
            </Button>
          )}
        </div>
      </div>

      <Alert tone="info">{t('agents.prototypeBanner')}</Alert>
      {!canInvestigate && (
        <Alert tone="warning">{t('agents.readOnlyNotice')}</Alert>
      )}

      {list && list.length > 0 && (
        <Card className="agt-panel">
          <div className="agt-selector-row">
            <Select
              label={t('agents.selectInvestigation')}
              value={effectiveId}
              onChange={(event) => {
                const next = new URLSearchParams(searchParams)
                if (event.target.value)
                  next.set('investigationId', event.target.value)
                else next.delete('investigationId')
                setSearchParams(next, { replace: true })
              }}
            >
              {list.map((item) => (
                <option
                  key={item.investigation.id}
                  value={item.investigation.id}
                >
                  {item.investigation.id} · {item.sourceReference} (
                  {statusLabel(item.investigation.status, t)})
                </option>
              ))}
            </Select>
            {snapshot && (
              <span
                className="agt-badge"
                style={{
                  ['--tone' as string]: statusTone(snapshot.investigation.status),
                }}
              >
                {statusLabel(snapshot.investigation.status, t)}
              </span>
            )}
          </div>
        </Card>
      )}

      {loading && !snapshot && !error ? (
        <Card className="agt-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="agt-panel">
          <ErrorState
            title={
              error.status === 404 ? t('agents.notFoundTitle') : t('failed')
            }
          >
            <p>
              {error.status === 404
                ? t('agents.notFoundBody')
                : t(error.translationKey)}
            </p>
            <Link className="btn primary" to="/investigations">
              {t('investigations.backToList')}
            </Link>
          </ErrorState>
        </Card>
      ) : !snapshot ? (
        <Card className="agt-panel">
          <EmptyState title={t('agents.noInvestigations')}>
            <Link className="btn primary" to="/investigations">
              {t('investigations.backToList')}
            </Link>
          </EmptyState>
        </Card>
      ) : (
        <>
          {snapshot.isLegacySeededRunning && (
            <Alert tone="warning">{t('agents.legacyRunningNotice')}</Alert>
          )}

          <Card className="agt-panel">
            <dl className="agt-meta-grid">
              <div className="agt-meta-item">
                <dt>{t('agents.dialog.reference')}</dt>
                <dd className="agt-mono">{snapshot.investigation.id}</dd>
              </div>
              <div className="agt-meta-item">
                <dt>{t('agents.dialog.source')}</dt>
                <dd className="agt-mono">{snapshot.sourceReference}</dd>
              </div>
              <div className="agt-meta-item">
                <dt>{t('agents.dialog.owner')}</dt>
                <dd>{snapshot.ownerName}</dd>
              </div>
              <div className="agt-meta-item">
                <dt>{t('agents.scenario')}</dt>
                <dd>
                  {t(
                    'mock.scenarios.' +
                      (snapshot.investigation.executionRun?.scenario ??
                        snapshot.configuredScenario),
                  )}
                </dd>
              </div>
              {snapshot.investigation.executionRun && (
                <>
                  <div className="agt-meta-item">
                    <dt>{t('agents.runId')}</dt>
                    <dd className="agt-mono">
                      {snapshot.investigation.executionRun.runId}
                    </dd>
                  </div>
                  <div className="agt-meta-item">
                    <dt>{t('agents.workflowVersion')}</dt>
                    <dd className="agt-mono">
                      {snapshot.investigation.executionRun.workflowVersion}
                    </dd>
                  </div>
                  <div className="agt-meta-item">
                    <dt>{t('agents.startedAt')}</dt>
                    <dd>
                      {formatIstDateTime(
                        snapshot.investigation.executionRun.startedAt,
                        i18n.language,
                      )}
                    </dd>
                  </div>
                  <div className="agt-meta-item">
                    <dt>{t('agents.elapsed')}</dt>
                    <dd className="agt-mono">
                      {elapsedMs !== null
                        ? `${(elapsedMs / 1000).toFixed(1)} s`
                        : '—'}
                    </dd>
                  </div>
                </>
              )}
              <div className="agt-meta-item">
                <dt>{t('agents.lastTransition')}</dt>
                <dd>
                  {formatIstDateTime(
                    snapshot.investigation.executionRun?.lastTransitionAt ??
                      snapshot.investigation.updatedAt,
                    i18n.language,
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <ExecutionSummary executions={snapshot.executions} />

          <Tabs
            label={t('shell.agents')}
            items={[
              {
                label: t('agents.views.pipeline'),
                panel: (
                  <div className="agt-workspace-grid">
                    <AgentExecutionPipeline
                      executions={snapshot.executions}
                      selectedAgent={selectedAgent}
                      onSelect={setSelectedAgent}
                    />
                    <AgentDetailPanel
                      agent={selectedAgent}
                      execution={activeExec}
                      investigationId={snapshot.investigation.id}
                    />
                  </div>
                ),
              },
              {
                label: t('agents.views.graph'),
                panel: (
                  <div className="agt-workspace-grid">
                    <AgentWorkflowGraph
                      executions={snapshot.executions}
                      selectedAgent={selectedAgent}
                      onSelect={setSelectedAgent}
                    />
                    <AgentDetailPanel
                      agent={selectedAgent}
                      execution={activeExec}
                      investigationId={snapshot.investigation.id}
                    />
                  </div>
                ),
              },
              {
                label: `${t('agents.views.timeline')} (${snapshot.events.length})`,
                panel: <ExecutionTimeline events={snapshot.events} />,
              },
            ]}
          />

          <StartExecutionDialog
            open={startOpen}
            investigationId={snapshot.investigation.id}
            sourceReference={snapshot.sourceReference}
            ownerName={snapshot.ownerName}
            complaintCount={snapshot.complaintCount}
            indicatorCount={snapshot.indicatorCount}
            agentCount={10}
            defaultScenario={snapshot.configuredScenario}
            onClose={() => setStartOpen(false)}
            onConfirm={async (scenario?: ExecutionScenario) => {
              if (!officer) return
              await services.investigations.execute(
                snapshot.investigation.id,
                { officerId: officer.id },
                scenario ? { scenario } : undefined,
              )
              setToast(t('agents.dialog.startedToast'))
            }}
          />

          <CancelInvestigationDialog
            open={cancelOpen}
            investigationId={snapshot.investigation.id}
            onClose={() => setCancelOpen(false)}
            onConfirm={async (reason) => {
              if (!officer) return
              await services.investigations.cancel(
                snapshot.investigation.id,
                { officerId: officer.id },
                reason,
              )
              setToast(t('investigations.cancelledToast'))
            }}
          />
        </>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
