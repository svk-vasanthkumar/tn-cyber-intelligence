import { ApiError } from '../errors'

export const BACKEND_REVIEW_DECISIONS = ['approved', 'returned'] as const
export type BackendReviewDecision = (typeof BACKEND_REVIEW_DECISIONS)[number]

export interface BackendReviewDecisionRequestDto {
  decision: BackendReviewDecision
  comment: string
  findings?: string | null
}

export interface BackendReviewVerdictDto {
  actor: string
  case_id: string
  decision: BackendReviewDecision
  comment: string
  findings: string | null
  created_at: string
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isBackendReviewDecision(
  value: unknown,
): value is BackendReviewDecision {
  return value === 'approved' || value === 'returned'
}

export function validateBackendReviewVerdictDto(
  raw: unknown,
): BackendReviewVerdictDto {
  if (!isRecord(raw)) {
    invalidResponse('Review verdict response must be an object.')
  }
  if (typeof raw.actor !== 'string' || !raw.actor.trim()) {
    invalidResponse('Review verdict actor must be a non-empty string.')
  }
  if (typeof raw.case_id !== 'string' || !raw.case_id.trim()) {
    invalidResponse('Review verdict case_id must be a non-empty string.')
  }
  if (!isBackendReviewDecision(raw.decision)) {
    invalidResponse('Review verdict decision must be approved or returned.')
  }
  if (typeof raw.comment !== 'string' || raw.comment.trim().length < 3) {
    invalidResponse('Review verdict comment must be at least 3 characters.')
  }
  if (raw.findings !== null && raw.findings !== undefined && typeof raw.findings !== 'string') {
    invalidResponse('Review verdict findings must be a string or null.')
  }
  if (
    typeof raw.created_at !== 'string' ||
    Number.isNaN(Date.parse(raw.created_at))
  ) {
    invalidResponse('Review verdict created_at timestamp is invalid.')
  }
  return {
    actor: raw.actor,
    case_id: raw.case_id,
    decision: raw.decision,
    comment: raw.comment,
    findings: typeof raw.findings === 'string' ? raw.findings : null,
    created_at: raw.created_at,
  }
}
