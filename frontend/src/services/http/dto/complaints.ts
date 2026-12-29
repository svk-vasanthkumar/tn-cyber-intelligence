import { ApiError } from '../errors'

export type BackendComplaintStatus = 'pending' | 'extracted'

export const BACKEND_COMPLAINT_STATUSES: readonly BackendComplaintStatus[] = [
  'pending',
  'extracted',
]

export interface BackendComplaintCreateRequestDto {
  complaint_ref: string
  description: string
  source?: string
  category?: string | null
}

export interface BackendComplaintDto {
  id: number
  complaint_ref: string
  description: string
  source: string
  category: string | null
  status: BackendComplaintStatus
  source_metadata: Record<string, unknown> | null
  created_at: string
}

export interface BackendComplaintListDto {
  total: number
  items: BackendComplaintDto[]
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value))
}

export function validateBackendComplaintDto(raw: unknown): BackendComplaintDto {
  if (!isRecord(raw)) invalidResponse('Complaint payload must be an object.')
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id < 1) {
    invalidResponse('Complaint id must be a positive integer.')
  }
  if (typeof raw.complaint_ref !== 'string' || !raw.complaint_ref.trim()) {
    invalidResponse('Complaint reference is missing or invalid.')
  }
  if (typeof raw.description !== 'string') {
    invalidResponse('Complaint description must be a string.')
  }
  if (typeof raw.source !== 'string' || !raw.source.trim()) {
    invalidResponse('Complaint source must be a non-empty string.')
  }
  if (raw.category !== null && raw.category !== undefined && typeof raw.category !== 'string') {
    invalidResponse('Complaint category must be a string or null.')
  }
  if (
    typeof raw.status !== 'string' ||
    !BACKEND_COMPLAINT_STATUSES.includes(raw.status as BackendComplaintStatus)
  ) {
    invalidResponse('Complaint status is unsupported.')
  }
  if (!isValidIsoTimestamp(raw.created_at)) {
    invalidResponse('Complaint created_at timestamp is invalid.')
  }
  if (
    raw.source_metadata !== null &&
    raw.source_metadata !== undefined &&
    !isRecord(raw.source_metadata)
  ) {
    invalidResponse('Complaint source_metadata must be an object or null.')
  }
  return {
    id: raw.id,
    complaint_ref: raw.complaint_ref,
    description: raw.description,
    source: raw.source,
    category: raw.category ?? null,
    status: raw.status as BackendComplaintStatus,
    source_metadata: isRecord(raw.source_metadata) ? raw.source_metadata : null,
    created_at: raw.created_at,
  }
}

export function validateBackendComplaintListDto(raw: unknown): BackendComplaintListDto {
  if (!isRecord(raw)) invalidResponse('Complaint list payload must be an object.')
  if (typeof raw.total !== 'number' || !Number.isInteger(raw.total) || raw.total < 0) {
    invalidResponse('Complaint list total must be a non-negative integer.')
  }
  if (!Array.isArray(raw.items)) {
    invalidResponse('Complaint list items must be an array.')
  }
  return {
    total: raw.total,
    items: raw.items.map(validateBackendComplaintDto),
  }
}
