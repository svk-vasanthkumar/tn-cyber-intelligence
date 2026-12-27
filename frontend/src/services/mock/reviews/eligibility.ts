import type {
  Investigation,
  Officer,
  OfficerReview,
  ReviewWorkflowState,
} from '../../../types/domain/models'
import { allows } from '../permissions'

export function isInvestigationReviewEligible(inv: Investigation): boolean {
  return inv.status === 'completed' || inv.status === 'partial'
}

export function latestReviewForInvestigation(
  reviews: OfficerReview[],
  investigationId: string,
): OfficerReview | null {
  const rows = reviews
    .filter((r) => r.investigationId === investigationId)
    .sort(
      (a, b) =>
        (b.revision ?? 1) - (a.revision ?? 1) ||
        b.createdAt.localeCompare(a.createdAt),
    )
  return rows[0] ?? null
}

/**
 * Resolves the independent review lifecycle state without altering execution status.
 * Legacy completed/partial investigations without an explicit submission remain eligible
 * as `pending` to preserve Phase 4.5-4.13 dashboard and queue compatibility.
 */
export function resolveReviewState(
  inv: Investigation,
  latestReview: OfficerReview | null,
): ReviewWorkflowState {
  if (latestReview) {
    // If resubmitted strictly after a 'returned' decision, treat as pending again.
    if (
      latestReview.decision === 'returned' &&
      inv.reviewSubmission &&
      inv.reviewSubmission.submittedAt.localeCompare(latestReview.createdAt) > 0
    ) {
      return 'pending'
    }
    return latestReview.decision
  }
  if (inv.reviewSubmission) return 'pending'
  if (isInvestigationReviewEligible(inv)) return 'pending'
  return 'not_submitted'
}

export function canOfficerDecideReview(
  inv: Investigation,
  officer: Officer,
  state: ReviewWorkflowState,
): boolean {
  if (!allows(officer.role, 'review')) return false
  if (!isInvestigationReviewEligible(inv)) return false
  // Mandatory self-review prohibition — applies to administrators as well.
  if (inv.investigatorId === officer.id) return false
  return state === 'pending'
}

export function canOfficerSubmitReview(
  inv: Investigation,
  officer: Officer,
  state: ReviewWorkflowState,
): boolean {
  if (!allows(officer.role, 'investigate')) return false
  if (!isInvestigationReviewEligible(inv)) return false
  if (
    inv.investigatorId !== officer.id &&
    !allows(officer.role, 'administer')
  ) {
    return false
  }
  return state === 'not_submitted' || state === 'returned'
}
