import type {
  AgentName,
  ExecutionScenario,
  Scenario,
  WorkflowAgentDefinition,
} from '../../types/domain/models'

export const WORKFLOW_VERSION = '1.0.0-backend-langgraph'

export const EXECUTION_SPEED_STORAGE_KEY = 'tnci.mock.executionSpeed'

/**
 * Matches PAYMENT_KEYWORDS in backend/app/agents/payment.py (read-only verified).
 */
export const PAYMENT_KEYWORDS_PATTERN =
  /\b(?:upi|refund|payment|transfer|deposit|advance fee|qr code|wallet|crypto|pay)\b|பணம்|கட்டணம்/i

export const EXECUTION_SCENARIOS: readonly ExecutionScenario[] = [
  'normal',
  'ai-unavailable',
  'ai-timeout',
  'recoverable-failure',
  'terminal-failure',
  'insufficient-source',
]

/**
 * Authoritative 10-agent workflow definition mirroring backend/app/services/workflow.py.
 * Execution uses sequential conditional edges in LangGraph StateGraph (not parallel branches).
 */
export const WORKFLOW_AGENTS: readonly WorkflowAgentDefinition[] = [
  {
    id: 'complaint',
    order: 1,
    dependencies: [],
    conditional: false,
    conditionKey: null,
    required: true,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'complaint_intake',
    simulatedDurationMs: 900,
    fastDurationMs: 35,
    backendReference: 'backend/app/services/workflow.py:complaint',
    deferredPhase: null,
  },
  {
    id: 'indicators',
    order: 2,
    dependencies: ['complaint'],
    conditional: false,
    conditionKey: null,
    required: true,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'indicator_extraction',
    simulatedDurationMs: 1100,
    fastDurationMs: 40,
    backendReference: 'backend/app/agents/extraction_agent.py',
    deferredPhase: null,
  },
  {
    id: 'correlation',
    order: 3,
    dependencies: ['indicators'],
    conditional: false,
    conditionKey: null,
    required: false,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'cross_complaint_correlation',
    simulatedDurationMs: 1200,
    fastDurationMs: 40,
    backendReference: 'backend/app/services/correlation_service.py',
    deferredPhase: null,
  },
  {
    id: 'website',
    order: 4,
    dependencies: ['correlation'],
    conditional: true,
    conditionKey: 'hasUrl',
    required: false,
    retryable: true,
    fallbackSupported: false,
    outputCategory: 'website_fixture_inspection',
    simulatedDurationMs: 1300,
    fastDurationMs: 35,
    backendReference: 'backend/app/agents/website.py',
    deferredPhase: '4.12',
  },
  {
    id: 'domain',
    order: 5,
    dependencies: ['website'],
    conditional: true,
    conditionKey: 'hasHost',
    required: false,
    retryable: true,
    fallbackSupported: false,
    outputCategory: 'domain_fixture_enrichment',
    simulatedDurationMs: 1300,
    fastDurationMs: 35,
    backendReference: 'backend/app/agents/domain.py',
    deferredPhase: '4.12',
  },
  {
    id: 'payment',
    order: 6,
    dependencies: ['domain'],
    conditional: true,
    conditionKey: 'hasPaymentSignal',
    required: false,
    retryable: true,
    fallbackSupported: false,
    outputCategory: 'payment_identifier_analysis',
    simulatedDurationMs: 1200,
    fastDurationMs: 35,
    backendReference: 'backend/app/agents/payment.py',
    deferredPhase: '4.12',
  },
  {
    id: 'context',
    order: 7,
    dependencies: ['payment'],
    conditional: false,
    conditionKey: null,
    required: false,
    retryable: true,
    fallbackSupported: true,
    outputCategory: 'contextual_analysis',
    simulatedDurationMs: 1800,
    fastDurationMs: 45,
    backendReference: 'backend/app/agents/context.py',
    deferredPhase: '4.12',
  },
  {
    id: 'risk',
    order: 8,
    dependencies: ['context'],
    conditional: false,
    conditionKey: null,
    required: false,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'preliminary_risk_signal',
    simulatedDurationMs: 1000,
    fastDurationMs: 35,
    backendReference: 'backend/app/agents/risk.py',
    deferredPhase: '4.13',
  },
  {
    id: 'evidence',
    order: 9,
    dependencies: ['risk'],
    conditional: false,
    conditionKey: null,
    required: false,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'evidence_manifest_preview',
    simulatedDurationMs: 1100,
    fastDurationMs: 35,
    backendReference: 'backend/app/services/evidence.py',
    deferredPhase: '4.13',
  },
  {
    id: 'report',
    order: 10,
    dependencies: ['evidence'],
    conditional: false,
    conditionKey: null,
    required: false,
    retryable: false,
    fallbackSupported: false,
    outputCategory: 'report_readiness_summary',
    simulatedDurationMs: 1000,
    fastDurationMs: 35,
    backendReference: 'backend/app/services/reports.py',
    deferredPhase: '4.14',
  },
]

export const WORKFLOW_AGENT_MAP: Readonly<
  Record<AgentName, WorkflowAgentDefinition>
> = Object.fromEntries(
  WORKFLOW_AGENTS.map((def) => [def.id, def]),
) as Record<AgentName, WorkflowAgentDefinition>

export const TERMINAL_FAILURE_AGENTS: ReadonlySet<AgentName> = new Set([
  'complaint',
  'indicators',
])

export function resolveExecutionScenario(scenario: Scenario): ExecutionScenario {
  if (
    scenario === 'ai-unavailable' ||
    scenario === 'ai-timeout' ||
    scenario === 'recoverable-failure' ||
    scenario === 'terminal-failure' ||
    scenario === 'insufficient-source'
  ) {
    return scenario
  }
  return 'normal'
}

export function isFastExecutionMode(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(EXECUTION_SPEED_STORAGE_KEY) === 'fast'
    }
  } catch {
    /* ignore storage errors */
  }
  return false
}

export function stepDelayMs(agent: AgentName, fastMode: boolean): number {
  const def = WORKFLOW_AGENT_MAP[agent]
  return fastMode ? def.fastDurationMs : def.simulatedDurationMs
}
