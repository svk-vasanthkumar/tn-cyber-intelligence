import type {
  BackendUploadErrorDto,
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
    errors: dto.errors.map(mapUploadError),
  }
}
