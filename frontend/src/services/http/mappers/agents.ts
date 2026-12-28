import {
  VERIFIED_WORKFLOW_AGENTS,
  type BackendAgentExecutionDto,
  type BackendAgentStatus,
  type VerifiedWorkflowAgent,
} from '../dto/agents'

export interface WorkflowAgentSpec {
  readonly id: VerifiedWorkflowAgent
  readonly order: number
  readonly conditional: boolean
  readonly supportsFallback: boolean
}

export const WORKFLOW_AGENT_SPECS: readonly WorkflowAgentSpec[] = [
  { id: 'complaint', order: 1, conditional: false, supportsFallback: false },
  { id: 'indicators', order: 2, conditional: false, supportsFallback: false },
  { id: 'correlation', order: 3, conditional: false, supportsFallback: false },
  { id: 'website', order: 4, conditional: true, supportsFallback: false },
  { id: 'domain', order: 5, conditional: true, supportsFallback: false },
  { id: 'payment', order: 6, conditional: true, supportsFallback: false },
  { id: 'context', order: 7, conditional: false, supportsFallback: true },
  { id: 'risk', order: 8, conditional: false, supportsFallback: false },
  { id: 'evidence', order: 9, conditional: false, supportsFallback: false },
  { id: 'report', order: 10, conditional: false, supportsFallback: false },
]

export interface ApiAgentExecution {
  readonly name: string
  readonly status: BackendAgentStatus
  readonly startedAt: string
  readonly attempts: number
  readonly elapsedMs: number | null
}

export type WorkflowStepState = BackendAgentStatus | 'not_reported'

export interface ApiWorkflowStepView {
  readonly spec: WorkflowAgentSpec
  readonly state: WorkflowStepState
  readonly execution: ApiAgentExecution | null
}

export interface ApiAgentProgressSummary {
  readonly totalSpecSteps: number
  readonly reportedCount: number
  readonly terminalCount: number
  readonly completedCount: number
  readonly failedCount: number
  readonly timeoutCount: number
  readonly runningCount: number
  readonly notReportedCount: number
}

export function mapBackendAgentExecutionDto(
  dto: BackendAgentExecutionDto,
): ApiAgentExecution {
  return {
    name: dto.name,
    status: dto.status,
    startedAt: dto.started_at,
    attempts: dto.attempts,
    elapsedMs: dto.elapsed_ms,
  }
}

export function mergeWorkflowWithExecutions(
  executions: readonly ApiAgentExecution[],
): ApiWorkflowStepView[] {
  const byName = new Map<string, ApiAgentExecution>()
  for (const exec of executions) {
    byName.set(exec.name, exec)
  }
  return WORKFLOW_AGENT_SPECS.map((spec) => {
    const execution = byName.get(spec.id) ?? null
    return {
      spec,
      state: execution ? execution.status : 'not_reported',
      execution,
    }
  })
}

export function computeAgentProgress(
  steps: readonly ApiWorkflowStepView[],
): ApiAgentProgressSummary {
  let completedCount = 0
  let failedCount = 0
  let timeoutCount = 0
  let runningCount = 0
  let notReportedCount = 0

  for (const step of steps) {
    switch (step.state) {
      case 'completed':
        completedCount += 1
        break
      case 'failed':
        failedCount += 1
        break
      case 'timeout':
        timeoutCount += 1
        break
      case 'running':
        runningCount += 1
        break
      default:
        notReportedCount += 1
        break
    }
  }

  const reportedCount = steps.length - notReportedCount
  const terminalCount = completedCount + failedCount + timeoutCount
  return {
    totalSpecSteps: VERIFIED_WORKFLOW_AGENTS.length,
    reportedCount,
    terminalCount,
    completedCount,
    failedCount,
    timeoutCount,
    runningCount,
    notReportedCount,
  }
}
