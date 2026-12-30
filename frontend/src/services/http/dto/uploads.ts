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
  skipped?: number
  duplicate_existing?: number
  duplicate_in_file?: number
  errors: BackendUploadErrorDto[]
}

export interface BackendColumnMappingDto {
  source_column: string
  target_field: string | null
  status: 'mapped' | 'suspect' | 'preserved'
}

export interface BackendUploadPreviewRowDto {
  row: number
  complaint_ref: string
  description_preview: string
  description_length: number
  source: string
  category: string | null
  status: 'valid' | 'invalid' | 'duplicate'
  duplicate_source: 'database' | 'file' | null
  errors: string[]
}

export interface BackendUploadPreviewResponseDto {
  filename: string
  file_size: number
  total_records: number
  valid_count: number
  invalid_count: number
  duplicate_count: number
  duplicate_existing: number
  duplicate_in_file: number
  detected_columns: string[]
  column_mapping: BackendColumnMappingDto[]
  rows: BackendUploadPreviewRowDto[]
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
    skipped: isNonNegativeInt(raw.skipped) ? raw.skipped : raw.duplicates,
    duplicate_existing: isNonNegativeInt(raw.duplicate_existing) ? raw.duplicate_existing : 0,
    duplicate_in_file: isNonNegativeInt(raw.duplicate_in_file) ? raw.duplicate_in_file : 0,
    errors: raw.errors.map(validateUploadError),
  }
}

export function validateBackendUploadPreviewResponseDto(
  raw: unknown,
): BackendUploadPreviewResponseDto {
  if (!isRecord(raw)) invalidResponse('Upload preview response must be an object.')
  if (typeof raw.filename !== 'string') invalidResponse('Preview filename must be a string.')
  if (!isNonNegativeInt(raw.file_size)) invalidResponse('Preview file_size must be a non-negative integer.')
  if (!isNonNegativeInt(raw.total_records)) invalidResponse('Preview total_records must be a non-negative integer.')
  if (!isNonNegativeInt(raw.valid_count)) invalidResponse('Preview valid_count must be a non-negative integer.')
  if (!isNonNegativeInt(raw.invalid_count)) invalidResponse('Preview invalid_count must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicate_count)) invalidResponse('Preview duplicate_count must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicate_existing)) invalidResponse('Preview duplicate_existing must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicate_in_file)) invalidResponse('Preview duplicate_in_file must be a non-negative integer.')
  if (!Array.isArray(raw.detected_columns)) invalidResponse('Preview detected_columns must be an array.')
  if (!Array.isArray(raw.column_mapping)) invalidResponse('Preview column_mapping must be an array.')
  if (!Array.isArray(raw.rows)) invalidResponse('Preview rows must be an array.')
  if (!Array.isArray(raw.errors)) invalidResponse('Preview errors must be an array.')
  return {
    filename: raw.filename,
    file_size: raw.file_size,
    total_records: raw.total_records,
    valid_count: raw.valid_count,
    invalid_count: raw.invalid_count,
    duplicate_count: raw.duplicate_count,
    duplicate_existing: raw.duplicate_existing,
    duplicate_in_file: raw.duplicate_in_file,
    detected_columns: raw.detected_columns.map((c) => String(c ?? '')),
    column_mapping: raw.column_mapping.map((item) => {
      if (!isRecord(item)) invalidResponse('Column mapping item must be an object.')
      const status = item.status
      if (status !== 'mapped' && status !== 'suspect' && status !== 'preserved') {
        invalidResponse('Invalid column mapping status.')
      }
      return {
        source_column: String(item.source_column ?? ''),
        target_field:
          item.target_field === null || item.target_field === undefined
            ? null
            : String(item.target_field),
        status,
      }
    }),
    rows: raw.rows.map((item) => {
      if (!isRecord(item)) invalidResponse('Preview row must be an object.')
      const status = item.status
      if (status !== 'valid' && status !== 'invalid' && status !== 'duplicate') {
        invalidResponse('Invalid preview row status.')
      }
      const dupSource = item.duplicate_source
      if (dupSource !== null && dupSource !== undefined && dupSource !== 'database' && dupSource !== 'file') {
        invalidResponse('Invalid preview duplicate_source.')
      }
      return {
        row: isNonNegativeInt(item.row) ? item.row : invalidResponse('Preview row index must be integer.'),
        complaint_ref: String(item.complaint_ref ?? ''),
        description_preview: String(item.description_preview ?? ''),
        description_length: isNonNegativeInt(item.description_length) ? item.description_length : 0,
        source: String(item.source ?? ''),
        category: item.category === null || item.category === undefined ? null : String(item.category),
        status,
        duplicate_source: dupSource ?? null,
        errors: Array.isArray(item.errors) ? item.errors.map((e) => String(e ?? '')) : [],
      }
    }),
    errors: raw.errors.map(validateUploadError),
  }
}
