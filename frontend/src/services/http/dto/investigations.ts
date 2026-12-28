import { ApiError } from '../errors'

export const BACKEND_INVESTIGATION_STATUSES = [
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
] as const

export type BackendInvestigationStatus =
  (typeof BACKEND_INVESTIGATION_STATUSES)[number]

export interface BackendStartInvestigationRequestDto {
  complaint_id: number
  request_key?: string
}

export interface BackendInvestigationStatusDto {
  id: string
  complaint_id: number
  status: BackendInvestigationStatus
  review_status: string
  created_at: string
  updated_at: string
}

export interface BackendInvestigationPageDto {
  total: number
  items: BackendInvestigationStatusDto[]
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidIso(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !Number.isNaN(Date.parse(value))
  )
}

export function validateBackendInvestigationStatusDto(
  raw: unknown,
): BackendInvestigationStatusDto {
  if (!isRecord(raw)) invalidResponse('Investigation status must be an object.')
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    invalidResponse('Investigation id must be a non-empty string.')
  }
  if (
    typeof raw.complaint_id !== 'number' ||
    !Number.isInteger(raw.complaint_id) ||
    raw.complaint_id < 1
  ) {
    invalidResponse('Investigation complaint_id must be a positive integer.')
  }
  if (
    typeof raw.status !== 'string' ||
    !BACKEND_INVESTIGATION_STATUSES.includes(
      raw.status as BackendInvestigationStatus,
    )
  ) {
    invalidResponse('Investigation status value is unsupported.')
  }
  if (typeof raw.review_status !== 'string' || !raw.review_status.trim()) {
    invalidResponse('Investigation review_status must be a non-empty string.')
  }
  if (!isValidIso(raw.created_at)) {
    invalidResponse('Investigation created_at timestamp is invalid.')
  }
  if (!isValidIso(raw.updated_at)) {
    invalidResponse('Investigation updated_at timestamp is invalid.')
  }
  return {
    id: raw.id,
    complaint_id: raw.complaint_id,
    status: raw.status as BackendInvestigationStatus,
    review_status: raw.review_status,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  }
}

export function validateBackendInvestigationPageDto(
  raw: unknown,
): BackendInvestigationPageDto {
  if (!isRecord(raw)) invalidResponse('Investigation page must be an object.')
  if (
    typeof raw.total !== 'number' ||
    !Number.isInteger(raw.total) ||
    raw.total < 0
  ) {
    invalidResponse('Investigation page total must be a non-negative integer.')
  }
  if (!Array.isArray(raw.items)) {
    invalidResponse('Investigation page items must be an array.')
  }
  return {
    total: raw.total,
    items: raw.items.map(validateBackendInvestigationStatusDto),
  }
}
