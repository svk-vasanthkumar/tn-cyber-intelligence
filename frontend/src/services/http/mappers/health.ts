import type { BackendHealthDto } from '../dto/health'

export interface BackendHealthResult {
  status: string
  project: string
  version: string
  database: string
  checkedAt: string
  roundTripMs: number
}

export function mapBackendHealthDto(
  dto: BackendHealthDto,
  roundTripMs: number,
  checkedAt = new Date().toISOString(),
): BackendHealthResult {
  return {
    status: dto.status,
    project: dto.project,
    version: dto.version,
    database: dto.database,
    checkedAt,
    roundTripMs: Math.max(0, Math.round(roundTripMs)),
  }
}
