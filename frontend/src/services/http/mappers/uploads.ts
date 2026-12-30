import type {
  BackendColumnMappingDto,
  BackendUploadErrorDto,
  BackendUploadPreviewResponseDto,
  BackendUploadPreviewRowDto,
  BackendUploadResponseDto,
} from '../dto/uploads'

export const API_UPLOAD_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  maxRows: 5000,
  maxExpandedXlsxBytes: 50 * 1024 * 1024,
  allowedExtensions: ['.csv', '.xlsx'] as const,
  requiredColumns: ['complaint_ref', 'description'] as const,
  optionalColumns: ['source', 'category'] as const,
  fieldName: 'file',
} as const

export interface ApiUploadError {
  readonly row: number
  readonly complaintRef: string | null
  readonly reason: string
}

export interface ApiUploadResult {
  readonly filename: string
  readonly totalRecords: number
  readonly imported: number
  readonly duplicates: number
  readonly invalid: number
  readonly skipped: number
  readonly duplicateExisting: number
  readonly duplicateInFile: number
  readonly errors: ApiUploadError[]
}

export interface ApiColumnMappingItem {
  readonly sourceColumn: string
  readonly targetField: string | null
  readonly status: 'mapped' | 'suspect' | 'preserved'
}

export interface ApiUploadPreviewRow {
  readonly row: number
  readonly complaintRef: string
  readonly descriptionPreview: string
  readonly descriptionLength: number
  readonly source: string
  readonly category: string | null
  readonly status: 'valid' | 'invalid' | 'duplicate'
  readonly duplicateSource: 'database' | 'file' | null
  readonly errors: string[]
}

export interface ApiUploadPreview {
  readonly filename: string
  readonly fileSize: number
  readonly totalRecords: number
  readonly validCount: number
  readonly invalidCount: number
  readonly duplicateCount: number
  readonly duplicateExisting: number
  readonly duplicateInFile: number
  readonly detectedColumns: string[]
  readonly columnMapping: ApiColumnMappingItem[]
  readonly rows: ApiUploadPreviewRow[]
  readonly errors: ApiUploadError[]
}

function mapUploadError(dto: BackendUploadErrorDto): ApiUploadError {
  return {
    row: dto.row,
    complaintRef: dto.complaint_ref,
    reason: dto.reason,
  }
}

export function mapBackendUploadResponseDto(
  dto: BackendUploadResponseDto,
): ApiUploadResult {
  return {
    filename: dto.filename,
    totalRecords: dto.total_records,
    imported: dto.imported,
    duplicates: dto.duplicates,
    invalid: dto.invalid,
    skipped: dto.skipped ?? dto.duplicates,
    duplicateExisting: dto.duplicate_existing ?? 0,
    duplicateInFile: dto.duplicate_in_file ?? 0,
    errors: dto.errors.map(mapUploadError),
  }
}

function mapColumnMapping(dto: BackendColumnMappingDto): ApiColumnMappingItem {
  return {
    sourceColumn: dto.source_column,
    targetField: dto.target_field,
    status: dto.status,
  }
}

function mapPreviewRow(dto: BackendUploadPreviewRowDto): ApiUploadPreviewRow {
  return {
    row: dto.row,
    complaintRef: dto.complaint_ref,
    descriptionPreview: dto.description_preview,
    descriptionLength: dto.description_length,
    source: dto.source,
    category: dto.category,
    status: dto.status,
    duplicateSource: dto.duplicate_source,
    errors: dto.errors,
  }
}

export function mapBackendUploadPreviewResponseDto(
  dto: BackendUploadPreviewResponseDto,
): ApiUploadPreview {
  return {
    filename: dto.filename,
    fileSize: dto.file_size,
    totalRecords: dto.total_records,
    validCount: dto.valid_count,
    invalidCount: dto.invalid_count,
    duplicateCount: dto.duplicate_count,
    duplicateExisting: dto.duplicate_existing,
    duplicateInFile: dto.duplicate_in_file,
    detectedColumns: dto.detected_columns,
    columnMapping: dto.column_mapping.map(mapColumnMapping),
    rows: dto.rows.map(mapPreviewRow),
    errors: dto.errors.map(mapUploadError),
  }
}
