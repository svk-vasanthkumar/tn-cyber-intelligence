import { Link } from 'react-router-dom'
import { Check, Circle, LoaderCircle, AlertTriangle, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export type WorkflowStepState = 'done' | 'current' | 'running' | 'failed' | 'pending'

export interface WorkflowStage {
  id:
    | 'register'
    | 'extract'
    | 'connections'
    | 'investigate'
    | 'findings'
    | 'review'
    | 'report'
  state: WorkflowStepState
  to?: string
}

export function GuidedWorkflow({
  stages,
  nextAction,
}: {
  stages: WorkflowStage[]
  nextAction?: { label: string; to?: string; onClick?: () => void; disabled?: boolean }
}) {
  const { t } = useTranslation()
  return (
    <section className="card wf-card" aria-label={t('workflow.title')}>
      <div className="wf-head">
        <h2>{t('workflow.title')}</h2>
        {nextAction && (
          nextAction.to ? (
            <Link className="btn primary" to={nextAction.to}>
              <span>{nextAction.label}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              className="btn primary"
              disabled={nextAction.disabled}
              onClick={nextAction.onClick}
            >
              <span>{nextAction.label}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )
        )}
      </div>
      <ol className="wf-steps">
        {stages.map((stage, idx) => {
          const Icon =
            stage.state === 'done'
              ? Check
              : stage.state === 'running'
                ? LoaderCircle
                : stage.state === 'failed'
                  ? AlertTriangle
                  : Circle
          const content = (
            <>
              <span className="wf-dot" aria-hidden="true">
                <Icon size={13} className={stage.state === 'running' ? 'spin' : undefined} />
              </span>
              <span className="wf-label">
                <small className="wf-num">{idx + 1}</small>
                <span>{t('workflow.stages.' + stage.id)}</span>
              </span>
            </>
          )
          return (
            <li
              key={stage.id}
              className="wf-step"
              data-state={stage.state}
              aria-current={stage.state === 'current' || stage.state === 'running' ? 'step' : undefined}
            >
              {stage.to ? <Link to={stage.to}>{content}</Link> : <div>{content}</div>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
