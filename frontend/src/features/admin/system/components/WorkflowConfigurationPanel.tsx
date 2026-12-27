import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  WORKFLOW_AGENTS,
  WORKFLOW_VERSION,
} from '../../../../services/mock/workflowDefinition'
import { Card } from '../../../../components/ui/Display'
import '../../../../styles/system.css'

const agentWorkspaceLink: Partial<Record<string, string>> = {
  complaint: '/complaints',
  indicators: '/intelligence/indicators',
  correlation: '/intelligence/correlation',
  risk: '/investigations/risk',
  evidence: '/evidence',
  report: '/reports',
}

export function WorkflowConfigurationPanel() {
  const { t } = useTranslation()
  return (
    <Card className="shell-panel stack">
      <div className="adm-toolbar">
        <div>
          <h2>{t('admin.system.workflowTitle')}</h2>
          <small className="sys-mono">{WORKFLOW_VERSION}</small>
        </div>
        <Link className="btn outline" to="/investigations/agents">
          {t('shell.agents')}
        </Link>
      </div>
      <p>{t('admin.system.workflowDescription')}</p>
      <ol className="sys-pipeline">
        {WORKFLOW_AGENTS.map((agent) => {
          const link = agentWorkspaceLink[agent.id]
          return (
            <li key={agent.id} className="sys-pipeline-step">
              <span className="sys-step-num" aria-hidden="true">
                {agent.order}
              </span>
              <div>
                <strong>
                  {t('agents.names.' + agent.id, { defaultValue: agent.id })}
                </strong>{' '}
                <small className="sys-mono">({agent.id})</small>
                <div className="sys-step-meta">
                  <span
                    className="adm-badge"
                    style={{
                      ['--tone' as string]: agent.conditional
                        ? 'var(--info)'
                        : 'var(--primary)',
                    }}
                  >
                    {t(
                      agent.conditional
                        ? 'admin.system.conditionalStage'
                        : 'admin.system.alwaysStage',
                    )}
                  </span>
                  {agent.fallbackSupported && (
                    <span
                      className="adm-badge"
                      style={{ ['--tone' as string]: 'var(--warning)' }}
                    >
                      {t('admin.system.fallbackSupported')}
                    </span>
                  )}
                  <span
                    className="adm-badge"
                    style={{ ['--tone' as string]: 'var(--success)' }}
                  >
                    {t('admin.system.simulatedReady')}
                  </span>
                </div>
                <small className="sys-mono">{agent.backendReference}</small>
              </div>
              {link && (
                <Link className="btn outline" to={link}>
                  {t('admin.system.openWorkspace')}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
