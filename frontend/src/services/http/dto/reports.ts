import { ApiError } from '../errors'
import {
  validateBackendAgentExecutionListDto,
  type BackendAgentExecutionDto,
} from './agents'
import {
  validateBackendEvidenceListDto,
  type BackendEvidenceMetadataDto,
} from './evidence'
import { isBackendReviewDecision, type BackendReviewDecision } from './reviews'

export const BACKEND_REPORT_CLASSIFICATIONS = [
  'preliminary',
  'officer-reviewed',
] as const
export type BackendReportClassification =
  (typeof BACKEND_REPORT_CLASSIFICATIONS)[number]

export interface BackendReportOfficerReviewDto {
  reviewer: string
  decision: BackendReviewDecision
  comment: string
  verified_findings: string | null
  timestamp: string
}

export interface BackendReportExportDto {
  id: string
  classification: BackendReportClassification
  generated_utc: string
  status: string
  summary: string
  observed_submission: Record<string, unknown>
  extracted_indicators: unknown[]
  linked_groups: unknown[]
  offline_analysis: Record<string, unknown>
  automated_suggestions: Record<string, unknown>
  priority: Record<string, unknown>
  unknown: unknown[]
  evidence: BackendEvidenceMetadataDto[]
  executions: BackendAgentExecutionDto[]
  officer_review: BackendReportOfficerReviewDto | null
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isBackendReportClassification(
  value: unknown,
): value is BackendReportClassification {
  return value === 'preliminary' || value === 'officer-reviewed'
}

function validateOfficerReview(
  raw: unknown,
): BackendReportOfficerReviewDto | null {
  if (raw === null || raw === undefined) return null
  if (!isRecord(raw)) {
    invalidResponse('Report officer_review must be an object or null.')
  }
  if (typeof raw.reviewer !== 'string' || !raw.reviewer.trim()) {
    invalidResponse('Report officer_review.reviewer must be a non-empty string.')
  }
  if (!isBackendReviewDecision(raw.decision)) {
    invalidResponse(
      'Report officer_review.decision must be approved or returned.',
    )
  }
  if (typeof raw.comment !== 'string') {
    invalidResponse('Report officer_review.comment must be a string.')
  }
  if (
    raw.verified_findings !== null &&
    raw.verified_findings !== undefined &&
    typeof raw.verified_findings !== 'string'
  ) {
    invalidResponse(
      'Report officer_review.verified_findings must be a string or null.',
    )
  }
  if (
    typeof raw.timestamp !== 'string' ||
    Number.isNaN(Date.parse(raw.timestamp))
  ) {
    invalidResponse('Report officer_review.timestamp is invalid.')
  }
  return {
    reviewer: raw.reviewer,
    decision: raw.decision,
    comment: raw.comment,
    verified_findings:
      typeof raw.verified_findings === 'string' ? raw.verified_findings : null,
    timestamp: raw.timestamp,
  }
}

export function validateBackendReportExportDto(
  raw: unknown,
): BackendReportExportDto {
  if (!isRecord(raw)) {
    invalidResponse('Report export response must be an object.')
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    invalidResponse('Report export id must be a non-empty string.')
  }
  if (!isBackendReportClassification(raw.classification)) {
    invalidResponse(
      'Report export classification must be preliminary or officer-reviewed.',
    )
  }
  if (
    typeof raw.generated_utc !== 'string' ||
    Number.isNaN(Date.parse(raw.generated_utc))
  ) {
    invalidResponse('Report export generated_utc timestamp is invalid.')
  }
  if (typeof raw.status !== 'string' || !raw.status.trim()) {
    invalidResponse('Report export status must be a non-empty string.')
  }
  if (typeof raw.summary !== 'string') {
    invalidResponse('Report export summary must be a string.')
  }
  if (!isRecord(raw.observed_submission)) {
    invalidResponse('Report observed_submission must be an object.')
  }
  if (!Array.isArray(raw.extracted_indicators)) {
    invalidResponse('Report extracted_indicators must be an array.')
  }
  if (!Array.isArray(raw.linked_groups)) {
    invalidResponse('Report linked_groups must be an array.')
  }
  if (!isRecord(raw.offline_analysis)) {
    invalidResponse('Report offline_analysis must be an object.')
  }
  if (!isRecord(raw.automated_suggestions)) {
    invalidResponse('Report automated_suggestions must be an object.')
  }
  if (!isRecord(raw.priority)) {
    invalidResponse('Report priority must be an object.')
  }
  if (!Array.isArray(raw.unknown)) {
    invalidResponse('Report unknown must be an array.')
  }
  const evidence = validateBackendEvidenceListDto(raw.evidence)
  const executions = validateBackendAgentExecutionListDto(raw.executions)
  const officer_review = validateOfficerReview(raw.officer_review)

  return {
    id: raw.id,
    classification: raw.classification,
    generated_utc: raw.generated_utc,
    status: raw.status,
    summary: raw.summary,
    observed_submission: raw.observed_submission,
    extracted_indicators: raw.extracted_indicators,
    linked_groups: raw.linked_groups,
    offline_analysis: raw.offline_analysis,
    automated_suggestions: raw.automated_suggestions,
    priority: raw.priority,
    unknown: raw.unknown,
    evidence,
    executions,
    officer_review,
  }
}
