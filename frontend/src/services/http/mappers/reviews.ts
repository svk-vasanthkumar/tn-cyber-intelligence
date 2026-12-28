import type { OfficerRole } from '../../../types/domain/models'
import {
  isBackendReviewDecision,
  type BackendReviewDecision,
  type BackendReviewDecisionRequestDto,
  type BackendReviewVerdictDto,
} from '../dto/reviews'

export type { BackendReviewDecision }

export interface ApiReviewDecisionInput {
  decision: BackendReviewDecision
  comment: string
  findings?: string | null
}

export interface ApiReviewVerdict {
  readonly actor: string
  readonly caseId: string
  readonly decision: BackendReviewDecision
  readonly comment: string
  readonly findings: string | null
  readonly createdAt: string
}

export const REVIEW_COMMENT_MIN = 3
export const REVIEW_COMMENT_MAX = 2000
export const REVIEW_FINDINGS_MAX = 4000

/**
 * Matches backend @access("reviewer") role check:
 * administrator and reviewer may submit review decisions.
 */
export function canDecideApiReview(role: OfficerRole | undefined): boolean {
  return role === 'administrator' || role === 'reviewer'
}

export function isReviewableInvestigation(investigation: {
  status: string
  reviewStatus: string
}): boolean {
  return (
    investigation.reviewStatus === 'pending' &&
    (investigation.status === 'completed' || investigation.status === 'partial')
  )
}

export function buildBackendReviewDecisionRequest(
  input: ApiReviewDecisionInput,
): BackendReviewDecisionRequestDto | null {
  if (!isBackendReviewDecision(input.decision)) return null
  const comment = input.comment.trim()
  if (comment.length < REVIEW_COMMENT_MIN || comment.length > REVIEW_COMMENT_MAX) {
    return null
  }
  const rawFindings =
    input.findings === null || input.findings === undefined
      ? null
      : input.findings.trim()
  if (rawFindings !== null && rawFindings.length > REVIEW_FINDINGS_MAX) {
    return null
  }
  return {
    decision: input.decision,
    comment,
    findings: rawFindings && rawFindings.length > 0 ? rawFindings : null,
  }
}

export function mapBackendReviewVerdictDto(
  dto: BackendReviewVerdictDto,
): ApiReviewVerdict {
  return {
    actor: dto.actor,
    caseId: dto.case_id,
    decision: dto.decision,
    comment: dto.comment,
    findings: dto.findings,
    createdAt: dto.created_at,
  }
}
