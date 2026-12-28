import type {
  BackendInvestigationPageDto,
  BackendInvestigationStatus,
  BackendInvestigationStatusDto,
} from '../dto/investigations'

export interface ApiInvestigation {
  readonly id: string
  readonly complaintId: number
  readonly status: BackendInvestigationStatus
  readonly reviewStatus: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface ApiInvestigationPage {
  readonly total: number
  readonly skip: number
  readonly limit: number
  readonly items: ApiInvestigation[]
}

export interface ApiStartInvestigationInput {
  complaintId: number
  requestKey?: string
}

export function isTerminalInvestigationStatus(
  status: BackendInvestigationStatus,
): boolean {
  return (
    status === 'completed' ||
    status === 'partial' ||
    status === 'failed' ||
    status === 'cancelled'
  )
}

export function isCancellableInvestigationStatus(
  status: BackendInvestigationStatus,
): boolean {
  return status === 'queued' || status === 'running'
}

export function generateInvestigationRequestKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return 'inv-' + crypto.randomUUID()
  }
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export function mapBackendInvestigationStatusDto(
  dto: BackendInvestigationStatusDto,
): ApiInvestigation {
  return {
    id: dto.id,
    complaintId: dto.complaint_id,
    status: dto.status,
    reviewStatus: dto.review_status,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  }
}

export function mapBackendInvestigationPageDto(
  dto: BackendInvestigationPageDto,
  skip: number,
  limit: number,
): ApiInvestigationPage {
  return {
    total: dto.total,
    skip,
    limit,
    items: dto.items.map(mapBackendInvestigationStatusDto),
  }
}
