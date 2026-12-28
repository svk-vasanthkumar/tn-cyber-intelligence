import type {
  BackendReportClassification,
  BackendReportExportDto,
} from '../dto/reports'
import type { BackendReviewDecision } from '../dto/reviews'
import {
  mapBackendAgentExecutionDto,
  type ApiAgentExecution,
} from './agents'
import {
  mapBackendEvidenceMetadataDto,
  type ApiEvidenceMetadata,
} from './evidence'

export type { BackendReportClassification }

export interface ApiReportOfficerReview {
  readonly reviewer: string
  readonly decision: BackendReviewDecision
  readonly comment: string
  readonly verifiedFindings: string | null
  readonly timestamp: string
}

export interface ApiReportExport {
  readonly id: string
  readonly classification: BackendReportClassification
  readonly generatedUtc: string
  readonly status: string
  readonly summary: string
  readonly observedSubmission: Record<string, unknown>
  readonly extractedIndicators: unknown[]
  readonly linkedGroups: unknown[]
  readonly offlineAnalysis: Record<string, unknown>
  readonly automatedSuggestions: Record<string, unknown>
  readonly priority: Record<string, unknown>
  readonly unknownItems: unknown[]
  readonly evidence: ApiEvidenceMetadata[]
  readonly executions: ApiAgentExecution[]
  readonly officerReview: ApiReportOfficerReview | null
  /** Original validated backend payload preserved for exact JSON download. */
  readonly rawDto: BackendReportExportDto
}

export function isReportEligibleStatus(status: string): boolean {
  return status === 'completed' || status === 'partial'
}

export function sanitizeReportFileName(
  caseId: string,
  ext: 'json' | 'pdf',
): string {
  const safe = caseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
  return `${safe || 'report'}.${ext}`
}

export function isPdfMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d    // -
  )
}

export function mapBackendReportExportDto(
  dto: BackendReportExportDto,
): ApiReportExport {
  return {
    id: dto.id,
    classification: dto.classification,
    generatedUtc: dto.generated_utc,
    status: dto.status,
    summary: dto.summary,
    observedSubmission: dto.observed_submission,
    extractedIndicators: dto.extracted_indicators,
    linkedGroups: dto.linked_groups,
    offlineAnalysis: dto.offline_analysis,
    automatedSuggestions: dto.automated_suggestions,
    priority: dto.priority,
    unknownItems: dto.unknown,
    evidence: dto.evidence.map(mapBackendEvidenceMetadataDto),
    executions: dto.executions.map(mapBackendAgentExecutionDto),
    officerReview: dto.officer_review
      ? {
          reviewer: dto.officer_review.reviewer,
          decision: dto.officer_review.decision,
          comment: dto.officer_review.comment,
          verifiedFindings: dto.officer_review.verified_findings,
          timestamp: dto.officer_review.timestamp,
        }
      : null,
    rawDto: dto,
  }
}
