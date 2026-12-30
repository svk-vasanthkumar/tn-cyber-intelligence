import type {
  BackendComplaintDto,
  BackendComplaintListDto,
  BackendComplaintStatus,
} from '../dto/complaints'

export const API_COMPLAINT_LIMITS = {
  referenceMin: 1,
  referenceMax: 100,
  descriptionMin: 10,
  descriptionMax: 50000,
  sourceMax: 100,
  categoryMax: 100,
  maxPageLimit: 100,
  defaultPageLimit: 25,
} as const

export interface ApiComplaint {
  readonly id: number
  readonly complaintRef: string
  readonly description: string
  readonly source: string
  readonly category: string | null
  readonly status: BackendComplaintStatus
  readonly sourceMetadata: Record<string, unknown> | null
  readonly createdAt: string
}

export interface ApiComplaintPage {
  readonly total: number
  readonly skip: number
  readonly limit: number
  readonly items: ApiComplaint[]
}

export interface ApiComplaintCreateInput {
  complaintRef: string
  description: string
  source?: string
  category?: string | null
  sourceMetadata?: Record<string, string | number | boolean | null> | null
}

export function mapBackendComplaintDto(dto: BackendComplaintDto): ApiComplaint {
  return {
    id: dto.id,
    complaintRef: dto.complaint_ref,
    description: dto.description,
    source: dto.source,
    category: dto.category,
    status: dto.status,
    sourceMetadata: dto.source_metadata,
    createdAt: dto.created_at,
  }
}

export function mapBackendComplaintListDto(
  dto: BackendComplaintListDto,
  skip: number,
  limit: number,
): ApiComplaintPage {
  return {
    total: dto.total,
    skip,
    limit,
    items: dto.items.map(mapBackendComplaintDto),
  }
}
