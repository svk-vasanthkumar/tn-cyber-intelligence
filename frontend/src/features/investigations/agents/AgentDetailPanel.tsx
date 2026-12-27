import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { AgentExecution, AgentName } from '../../../types/domain/models'
import { WORKFLOW_AGENT_MAP } from '../../../services/mock/workflowDefinition'
import { Alert, Card, EmptyState } from '../../../components/ui/Display'
import {
  formatIstDateTime,
  statusLabel,
  statusTone,
} from '../../dashboard/utils/format'

const specialistAgents = new Set<AgentName>([
  'website',
  'domain',
  'payment',
  'context',
])

export function AgentDetailPanel({
  agent,
  execution,
  investigationId,
}: {
  agent: AgentName | null
  execution: AgentExecution | undefined
  investigationId?: string
}) {
  const { t, i18n } = useTranslation()

  if (!agent) {
    return (
      <Card className="agt-panel">
        <h2>{t('agents.detail.title')}</h2>
        <EmptyState title={t('agents.detail.selectHint')} />
      </Card>
    )
  }

  const def = WORKFLOW_AGENT_MAP[agent]
  const status = execution?.status ?? 'waiting'

  return (
    <Card className="agt-panel">
      <div className="agt-panel-head">
        <h2>{t('agents.names.' + agent)}</h2>
        <span
          className="agt-badge"
          style={{ ['--tone' as string]: statusTone(status) }}
        >
          {statusLabel(status, t)}
        </span>
      </div>

      <p>{t('agents.descriptions.' + agent)}</p>

      <dl className="agt-meta-grid">
        <div className="agt-meta-item">
          <dt>{t('agents.detail.agentId')}</dt>
          <dd className="agt-mono">{def.id}</dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.executionMode')}</dt>
          <dd>
            {execution?.executionMode
              ? t('agents.modes.' + execution.executionMode)
              : t('agents.notRunYet')}
          </dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.attempts')}</dt>
          <dd>{execution ? execution.attempts : 0}</dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.elapsed')}</dt>
          <dd>
            {execution?.elapsedMs !== undefined && execution.elapsedMs !== null
              ? `${execution.elapsedMs} ms`
              : '—'}
          </dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.startedAt')}</dt>
          <dd>
            {execution
              ? formatIstDateTime(execution.startedAt, i18n.language)
              : '—'}
          </dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.completedAt')}</dt>
          <dd>
            {execution?.completedAt
              ? formatIstDateTime(execution.completedAt, i18n.language)
              : '—'}
          </dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.inputCount')}</dt>
          <dd>{execution?.inputCount ?? '—'}</dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.outputCategory')}</dt>
          <dd className="agt-mono">{execution?.outputCategory ?? def.outputCategory}</dd>
        </div>
        <div className="agt-meta-item">
          <dt>{t('agents.detail.backendRef')}</dt>
          <dd className="agt-mono">{def.backendReference}</dd>
        </div>
      </dl>

      {execution?.fallbackReason && (
        <Alert tone="warning">
          <strong>{t('agents.detail.fallbackReason')}:</strong>{' '}
          {t('agents.fallbackReasons.' + execution.fallbackReason, {
            defaultValue: execution.fallbackReason,
          })}
        </Alert>
      )}

      {execution?.skipReason && (
        <Alert tone="info">
          <strong>{t('agents.detail.skipReason')}:</strong>{' '}
          {t('agents.skipReasons.' + execution.skipReason, {
            defaultValue: execution.skipReason,
          })}
        </Alert>
      )}

      {execution?.errorMessage && (
        <Alert tone="error">
          <strong>{t('agents.detail.errorMessage')}:</strong>{' '}
          {execution.errorMessage}
        </Alert>
      )}

      {execution?.summary && (
        <div className="stack">
          <h3>{t('agents.detail.summaryLabel')}</h3>
          <p>{execution.summary}</p>
        </div>
      )}

      {execution?.warnings && execution.warnings.length > 0 && (
        <div className="stack">
          <h3>{t('agents.detail.warnings')}</h3>
          <ul>
            {execution.warnings.map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {(execution?.deferredNotice || def.deferredPhase) &&
        !(
          investigationId &&
          specialistAgents.has(agent) &&
          execution?.status === 'completed'
        ) && (
          <Alert tone="info">
            <strong>{t('agents.detail.deferredNotice')}:</strong>{' '}
            {execution?.deferredNotice ?? `Phase ${def.deferredPhase}`}
          </Alert>
        )}

      {investigationId &&
        specialistAgents.has(agent) &&
        execution?.status === 'completed' && (
          <div className="row">
            <Link
              className="btn primary"
              to={`/investigations/${encodeURIComponent(investigationId)}/intelligence/${agent}`}
            >
              {t('specialists.openWorkspace')}
            </Link>
          </div>
        )}

      {investigationId && agent === 'risk' && execution?.status === 'completed' && (
        <div className="row">
          <Link
            className="btn primary"
            to={`/investigations/${encodeURIComponent(investigationId)}/risk`}
          >
            {t('riskAssessments.openDetail')}
          </Link>
        </div>
      )}

      {investigationId && agent === 'evidence' && execution?.status === 'completed' && (
        <div className="row">
          <Link
            className="btn primary"
            to={`/evidence?investigationId=${encodeURIComponent(investigationId)}`}
          >
            {t('evidenceRepo.openEvidence')}
          </Link>
        </div>
      )}

      {investigationId && agent === 'report' && execution?.status === 'completed' && (
        <div className="row">
          <Link
            className="btn primary"
            to={`/reports/generate?investigationId=${encodeURIComponent(investigationId)}`}
          >
            {t('reportFlow.openGenerate')}
          </Link>
        </div>
      )}

      <small>{t('agents.detail.noExternalNote')}</small>
    </Card>
  )
}
