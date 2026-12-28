import type {
  BackendRiskHistoryEntryDto,
  BackendRiskPriorityDto,
} from '../dto/risk'

export interface ApiRiskFactor {
  readonly dimension: string
  readonly reason: string
  readonly points: number
  readonly reference: string
}

export interface ApiRiskPriority {
  readonly version: string
  readonly score: number
  readonly level: string
  readonly dimensions: Record<string, number | null>
  readonly contributions: ApiRiskFactor[]
  readonly rawTotal: number
  readonly capped: boolean
  readonly coverage: string[]
  readonly missing: string[]
  readonly interpretation: string
}

export interface ApiRiskHistoryEntry {
  readonly investigationId: string
  readonly reviewStatus: string
  readonly createdAt: string
  readonly priority: ApiRiskPriority
}

export function mapBackendRiskPriorityDto(
  dto: BackendRiskPriorityDto,
): ApiRiskPriority {
  const rawTotal = dto.contributions.reduce((sum, f) => sum + f.points, 0)
  return {
    version: dto.version,
    score: dto.score,
    level: dto.level,
    dimensions: { ...dto.dimensions },
    contributions: dto.contributions.map((f) => ({ ...f })),
    rawTotal,
    capped: rawTotal > dto.score,
    coverage: [...dto.coverage],
    missing: [...dto.missing],
    interpretation: dto.interpretation,
  }
}

export function mapBackendRiskHistoryDto(
  rows: BackendRiskHistoryEntryDto[],
): ApiRiskHistoryEntry[] {
  return rows.map((row) => ({
    investigationId: row.investigation_id,
    reviewStatus: row.review_status,
    createdAt: row.created_at,
    priority: mapBackendRiskPriorityDto(row.priority),
  }))
}
