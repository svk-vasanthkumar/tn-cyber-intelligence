import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Cpu,
  SkipForward,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  AgentExecution,
  AgentName,
  AgentStatus,
} from '../../../types/domain/models'
import { WORKFLOW_AGENTS } from '../../../services/mock/workflowDefinition'
import { Card } from '../../../components/ui/Display'
import {
  formatIstTime,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'

function StatusIcon({ status }: { status: AgentStatus | 'not_run' }) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 size={14} aria-hidden="true" />
    case 'running':
      return <Activity size={14} aria-hidden="true" />
    case 'failed':
    case 'timeout':
      return <XCircle size={14} aria-hidden="true" />
    case 'skipped':
      return <SkipForward size={14} aria-hidden="true" />
    case 'cancelled':
      return <AlertTriangle size={14} aria-hidden="true" />
    default:
      return <Clock3 size={14} aria-hidden="true" />
  }
}

export function AgentExecutionPipeline({
  executions,
  selectedAgent,
  onSelect,
}: {
  executions: AgentExecution[]
  selectedAgent: AgentName | null
  onSelect: (agent: AgentName) => void
}) {
  const { t, i18n } = useTranslation()
  const execMap = new Map(executions.map((row) => [row.agent, row]))

  return (
    <Card className="agt-panel">
      <div className="agt-panel-head">
        <h2>{t('agents.pipeline.title')}</h2>
        <small className="agt-mono">10 agents</small>
      </div>
      <ol className="agt-pipeline">
        {WORKFLOW_AGENTS.map((def) => {
          const exec = execMap.get(def.id)
          const status = exec?.status ?? 'waiting'
          const selected = selectedAgent === def.id
          return (
            <li key={def.id}>
              <button
                type="button"
                className="agt-step-btn"
                data-selected={selected}
                data-status={status}
                aria-pressed={selected}
                onClick={() => onSelect(def.id)}
              >
                <span className="agt-step-order" aria-hidden="true">
                  {def.order}
                </span>
                <span className="agt-step-body">
                  <span className="agt-step-title">
                    <strong>{t('agents.names.' + def.id)}</strong>
                    {def.required && (
                      <span
                        className="agt-badge"
                        style={{ ['--tone' as string]: 'var(--primary)' }}
                      >
                        {t('agents.requiredBadge')}
                      </span>
                    )}
                    {def.conditional && (
                      <span className="agt-badge">
                        {t('agents.conditionalBadge')}
                      </span>
                    )}
                    {exec?.executionMode === 'fallback' && (
                      <span
                        className="agt-badge"
                        style={{ ['--tone' as string]: 'var(--warning)' }}
                      >
                        <Cpu size={12} aria-hidden="true" />
                        {t('agents.fallbackBadge')}
                      </span>
                    )}
                  </span>
                  <span className="agt-step-desc">
                    {t('agents.descriptions.' + def.id)}
                  </span>
                </span>
                <span className="agt-step-meta">
                  <span
                    className="agt-badge"
                    style={{ ['--tone' as string]: statusTone(status) }}
                  >
                    <StatusIcon status={exec ? status : 'not_run'} />
                    {statusLabel(status, t)}
                  </span>
                  <small className="agt-mono">
                    {exec?.elapsedMs !== undefined && exec.elapsedMs !== null
                      ? `${exec.elapsedMs} ms`
                      : exec
                        ? formatIstTime(exec.startedAt, i18n.language)
                        : '—'}
                  </small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
