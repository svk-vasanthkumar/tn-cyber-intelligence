import { ApiError } from '../errors'

export interface BackendEvidenceMetadataDto {
  id: string
  case_id: string
  kind: string
  source: string
  size: number
  digest: string
  created_at: string
}

export interface BackendEvidenceVerifyDto {
  intact: boolean
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isValidSha256Hex(value: string): boolean {
  return /^[0-9a-f]{64}$/i.test(value)
}

export function validateBackendEvidenceMetadataDto(
  raw: unknown,
): BackendEvidenceMetadataDto {
  if (!isRecord(raw)) invalidResponse('Evidence metadata must be an object.')
  if (typeof raw.id !== 'string' || !/^[0-9a-f]{32}$/i.test(raw.id)) {
    invalidResponse('Evidence id must be a 32-character hex identifier.')
  }
  if (typeof raw.case_id !== 'string' || !raw.case_id.trim()) {
    invalidResponse('Evidence case_id must be a non-empty string.')
  }
  if (typeof raw.kind !== 'string' || !raw.kind.trim()) {
    invalidResponse('Evidence kind must be a non-empty string.')
  }
  if (typeof raw.source !== 'string') {
    invalidResponse('Evidence source must be a string.')
  }
  if (typeof raw.size !== 'number' || !Number.isInteger(raw.size) || raw.size < 0) {
    invalidResponse('Evidence size must be a non-negative integer.')
  }
  if (typeof raw.digest !== 'string' || !isValidSha256Hex(raw.digest)) {
    invalidResponse('Evidence digest must be a 64-character SHA-256 hex string.')
  }
  if (typeof raw.created_at !== 'string' || Number.isNaN(Date.parse(raw.created_at))) {
    invalidResponse('Evidence created_at timestamp is invalid.')
  }
  return {
    id: raw.id,
    case_id: raw.case_id,
    kind: raw.kind,
    source: raw.source,
    size: raw.size,
    digest: raw.digest.toLowerCase(),
    created_at: raw.created_at,
  }
}

export function validateBackendEvidenceListDto(
  raw: unknown,
): BackendEvidenceMetadataDto[] {
  if (!Array.isArray(raw)) {
    invalidResponse('Evidence list response must be an array.')
  }
  return raw.map(validateBackendEvidenceMetadataDto)
}

export function validateBackendEvidenceVerifyDto(
  raw: unknown,
): BackendEvidenceVerifyDto {
  if (!isRecord(raw) || typeof raw.intact !== 'boolean') {
    invalidResponse('Evidence verify response must contain boolean intact.')
  }
  return { intact: raw.intact }
}
