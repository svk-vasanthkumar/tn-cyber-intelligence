import { ApiError } from '../errors'

export interface BackendRiskFactorDto {
  dimension: string
  reason: string
  points: number
  reference: string
}

export interface BackendRiskPriorityDto {
  version: string
  score: number
  level: string
  dimensions: Record<string, number | null>
  contributions: BackendRiskFactorDto[]
  coverage: string[]
  missing: string[]
  interpretation: string
}

export interface BackendRiskHistoryEntryDto {
  investigation_id: string
  review_status: string
  created_at: string
  priority: BackendRiskPriorityDto
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateBackendRiskPriorityDto(
  raw: unknown,
): BackendRiskPriorityDto {
  if (!isRecord(raw)) invalidResponse('Risk priority payload must be an object.')
  if (typeof raw.version !== 'string' || !raw.version.trim()) {
    invalidResponse('Risk version must be a non-empty string.')
  }
  if (
    typeof raw.score !== 'number' ||
    !Number.isFinite(raw.score) ||
    raw.score < 0 ||
    raw.score > 100
  ) {
    invalidResponse('Risk score must be a number between 0 and 100.')
  }
  if (typeof raw.level !== 'string' || !raw.level.trim()) {
    invalidResponse('Risk level must be a non-empty string.')
  }
  if (!isRecord(raw.dimensions)) {
    invalidResponse('Risk dimensions must be an object.')
  }
  const dimensions: Record<string, number | null> = {}
  for (const [k, v] of Object.entries(raw.dimensions)) {
    if (v === null) {
      dimensions[k] = null
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      dimensions[k] = v
    } else {
      invalidResponse(`Risk dimension "${k}" must be a number or null.`)
    }
  }
  if (!Array.isArray(raw.contributions)) {
    invalidResponse('Risk contributions must be an array.')
  }
  const contributions: BackendRiskFactorDto[] = raw.contributions.map((item) => {
    if (!isRecord(item)) invalidResponse('Risk factor must be an object.')
    if (
      typeof item.dimension !== 'string' ||
      typeof item.reason !== 'string' ||
      typeof item.points !== 'number' ||
      !Number.isFinite(item.points) ||
      typeof item.reference !== 'string'
    ) {
      invalidResponse('Risk factor fields are invalid.')
    }
    return {
      dimension: item.dimension,
      reason: item.reason,
      points: item.points,
      reference: item.reference,
    }
  })
  const coverage = Array.isArray(raw.coverage)
    ? raw.coverage.filter((x): x is string => typeof x === 'string')
    : []
  const missing = Array.isArray(raw.missing)
    ? raw.missing.filter((x): x is string => typeof x === 'string')
    : []
  const interpretation =
    typeof raw.interpretation === 'string'
      ? raw.interpretation
      : 'Provisional review priority only. Missing evidence cannot establish safety.'
  return {
    version: raw.version,
    score: raw.score,
    level: raw.level,
    dimensions,
    contributions,
    coverage,
    missing,
    interpretation,
  }
}

export function validateBackendRiskHistoryDto(
  raw: unknown,
): BackendRiskHistoryEntryDto[] {
  if (!Array.isArray(raw)) {
    invalidResponse('Risk history response must be an array.')
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) invalidResponse('Risk history entry must be an object.')
    if (typeof entry.investigation_id !== 'string' || !entry.investigation_id.trim()) {
      invalidResponse('Risk history investigation_id is invalid.')
    }
    if (typeof entry.review_status !== 'string') {
      invalidResponse('Risk history review_status must be a string.')
    }
    if (typeof entry.created_at !== 'string' || Number.isNaN(Date.parse(entry.created_at))) {
      invalidResponse('Risk history created_at timestamp is invalid.')
    }
    return {
      investigation_id: entry.investigation_id,
      review_status: entry.review_status,
      created_at: entry.created_at,
      priority: validateBackendRiskPriorityDto(entry.priority),
    }
  })
}
