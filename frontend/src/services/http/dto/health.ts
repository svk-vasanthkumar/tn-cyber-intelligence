import { ApiError } from '../errors'

/**
 * Exact response contract returned by backend/app/api/health.py (GET /api/v1/health).
 */
export interface BackendHealthDto {
  status: string
  project: string
  version: string
  database: string
}

export function validateBackendHealthDto(value: unknown): BackendHealthDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Health response must be a JSON object.',
    )
  }
  const record = value as Record<string, unknown>
  const { status, project, version, database } = record
  if (
    typeof status !== 'string' ||
    !status.trim() ||
    typeof project !== 'string' ||
    !project.trim() ||
    typeof version !== 'string' ||
    !version.trim() ||
    typeof database !== 'string' ||
    !database.trim()
  ) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Health response is missing required status, project, version, or database fields.',
    )
  }
  return {
    status: status.trim(),
    project: project.trim(),
    version: version.trim(),
    database: database.trim(),
  }
}
