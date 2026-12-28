import { ApiError } from '../errors'

export interface BackendUploadErrorDto {
  row: number
  complaint_ref: string | null
  reason: string
}

export interface BackendUploadResponseDto {
  filename: string
  total_records: number
  imported: number
  duplicates: number
  invalid: number
  errors: BackendUploadErrorDto[]
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function validateUploadError(raw: unknown): BackendUploadErrorDto {
  if (!isRecord(raw)) invalidResponse('Upload error entry must be an object.')
  if (!isNonNegativeInt(raw.row)) invalidResponse('Upload error row must be an integer.')
  if (raw.complaint_ref !== null && raw.complaint_ref !== undefined && typeof raw.complaint_ref !== 'string') {
    invalidResponse('Upload error complaint_ref must be a string or null.')
  }
  if (typeof raw.reason !== 'string') {
    invalidResponse('Upload error reason must be a string.')
  }
  return {
    row: raw.row,
    complaint_ref: raw.complaint_ref ?? null,
    reason: raw.reason,
  }
}

export function validateBackendUploadResponseDto(raw: unknown): BackendUploadResponseDto {
  if (!isRecord(raw)) invalidResponse('Upload response must be an object.')
  if (typeof raw.filename !== 'string') invalidResponse('Upload filename must be a string.')
  if (!isNonNegativeInt(raw.total_records)) invalidResponse('Upload total_records must be a non-negative integer.')
  if (!isNonNegativeInt(raw.imported)) invalidResponse('Upload imported count must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicates)) invalidResponse('Upload duplicates count must be a non-negative integer.')
  if (!isNonNegativeInt(raw.invalid)) invalidResponse('Upload invalid count must be a non-negative integer.')
  if (!Array.isArray(raw.errors)) invalidResponse('Upload errors must be an array.')
  return {
    filename: raw.filename,
    total_records: raw.total_records,
    imported: raw.imported,
    duplicates: raw.duplicates,
    invalid: raw.invalid,
    errors: raw.errors.map(validateUploadError),
  }
}
