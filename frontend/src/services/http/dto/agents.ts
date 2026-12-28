import { ApiError } from '../errors'

export const VERIFIED_WORKFLOW_AGENTS = [
  'complaint',
  'indicators',
  'correlation',
  'website',
  'domain',
  'payment',
  'context',
  'risk',
  'evidence',
  'report',
] as const

export type VerifiedWorkflowAgent = (typeof VERIFIED_WORKFLOW_AGENTS)[number]

export const BACKEND_AGENT_STATUSES = [
  'running',
  'completed',
  'failed',
  'timeout',
] as const

export type BackendAgentStatus = (typeof BACKEND_AGENT_STATUSES)[number]

export interface BackendAgentExecutionDto {
  name: string
  status: BackendAgentStatus
  started_at: string
  attempts: number
  elapsed_ms: number | null
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateBackendAgentExecutionDto(
  raw: unknown,
): BackendAgentExecutionDto {
  if (!isRecord(raw)) invalidResponse('Agent execution record must be an object.')
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    invalidResponse('Agent name must be a non-empty string.')
  }
  if (
    typeof raw.status !== 'string' ||
    !BACKEND_AGENT_STATUSES.includes(raw.status as BackendAgentStatus)
  ) {
    invalidResponse('Agent status value is unsupported.')
  }
  if (typeof raw.started_at !== 'string' || Number.isNaN(Date.parse(raw.started_at))) {
    invalidResponse('Agent started_at timestamp is invalid.')
  }
  if (
    typeof raw.attempts !== 'number' ||
    !Number.isInteger(raw.attempts) ||
    raw.attempts < 0
  ) {
    invalidResponse('Agent attempts must be a non-negative integer.')
  }
  if (
    raw.elapsed_ms !== null &&
    raw.elapsed_ms !== undefined &&
    (typeof raw.elapsed_ms !== 'number' || !Number.isFinite(raw.elapsed_ms) || raw.elapsed_ms < 0)
  ) {
    invalidResponse('Agent elapsed_ms must be a non-negative number or null.')
  }
  return {
    name: raw.name,
    status: raw.status as BackendAgentStatus,
    started_at: raw.started_at,
    attempts: raw.attempts,
    elapsed_ms: raw.elapsed_ms ?? null,
  }
}

export function validateBackendAgentExecutionListDto(
  raw: unknown,
): BackendAgentExecutionDto[] {
  if (!Array.isArray(raw)) {
    invalidResponse('Agent execution list must be an array.')
  }
  return raw.map(validateBackendAgentExecutionDto)
}
