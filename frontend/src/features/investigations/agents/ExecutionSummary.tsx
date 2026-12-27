import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Cpu,
  Layers,
  SkipForward,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AgentExecution } from '../../../types/domain/models'
import { WORKFLOW_AGENTS } from '../../../services/mock/workflowDefinition'
import { Card } from '../../../components/ui/Display'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import { formatNumber } from '../../dashboard/utils/format'

const terminalStatuses = new Set([
  'completed',
  'failed',
  'timeout',
  'skipped',
  'cancelled',
])

export function ExecutionSummary({
  executions,
}: {
  executions: AgentExecution[]
}) {
  const { t, i18n } = useTranslation()
  const total = WORKFLOW_AGENTS.length
  const byExec = new Map(executions.map((row) => [row.agent, row]))

  let waiting = 0
  let running = 0
  let completed = 0
  let failed = 0
  let skipped = 0
  let cancelled = 0
  let fallback = 0
  let processed = 0

  for (const def of WORKFLOW_AGENTS) {
    const row = byExec.get(def.id)
    if (!row) {
      waiting++
      continue
    }
    if (terminalStatuses.has(row.status)) processed++
    if (row.executionMode === 'fallback') fallback++
    switch (row.status) {
      case 'waiting':
        waiting++
        break
      case 'running':
        running++
        break
      case 'completed':
        completed++
        break
      case 'failed':
      case 'timeout':
        failed++
        break
      case 'skipped':
        skipped++
        break
      case 'cancelled':
        cancelled++
        break
    }
  }

  const processedPct = Math.round((processed / total) * 100)
  const successPct = Math.round((completed / total) * 100)

  return (
    <div className="agt-root">
      <div className="agt-stats">
        <DashboardStatCard
          label={t('agents.summary.total')}
          value={total}
          icon={Layers}
        />
        <DashboardStatCard
          label={t('agents.summary.waiting')}
          value={waiting}
          icon={Clock3}
        />
        <DashboardStatCard
          label={t('agents.summary.running')}
          value={running}
          icon={Activity}
          accent="primary"
        />
        <DashboardStatCard
          label={t('agents.summary.completed')}
          value={completed}
          icon={CheckCircle2}
          accent="success"
        />
        <DashboardStatCard
          label={t('agents.summary.failed')}
          value={failed}
          icon={XCircle}
          accent={failed > 0 ? 'error' : 'primary'}
        />
        <DashboardStatCard
          label={t('agents.summary.skipped')}
          value={skipped}
          icon={SkipForward}
        />
        <DashboardStatCard
          label={t('agents.summary.fallback')}
          value={fallback}
          icon={Cpu}
          accent={fallback > 0 ? 'warning' : 'primary'}
        />
        <DashboardStatCard
          label={t('agents.summary.cancelled')}
          value={cancelled}
          icon={AlertTriangle}
        />
      </div>

      <Card className="agt-panel">
        <div className="agt-progress-grid">
          <div className="agt-progress-box">
            <div className="agt-progress-head">
              <span>{t('agents.processedProgress')}</span>
              <span>
                {t('agents.processedCaption', {
                  done: formatNumber(processed, i18n.language),
                  total: formatNumber(total, i18n.language),
                })}{' '}
                ({processedPct}%)
              </span>
            </div>
            <div
              className="agt-progress-track"
              role="progressbar"
              aria-label={t('agents.processedProgress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={processedPct}
            >
              <div
                className="agt-progress-fill"
                style={{
                  width: `${processedPct}%`,
                  ['--fill' as string]:
                    failed > 0 ? 'var(--warning)' : 'var(--primary)',
                }}
              />
            </div>
          </div>

          <div className="agt-progress-box">
            <div className="agt-progress-head">
              <span>{t('agents.successProgress')}</span>
              <span>
                {t('agents.successCaption', {
                  ok: formatNumber(completed, i18n.language),
                  total: formatNumber(total, i18n.language),
                })}{' '}
                ({successPct}%)
              </span>
            </div>
            <div
              className="agt-progress-track"
              role="progressbar"
              aria-label={t('agents.successProgress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={successPct}
            >
              <div
                className="agt-progress-fill"
                style={{
                  width: `${successPct}%`,
                  ['--fill' as string]: 'var(--success)',
                }}
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
