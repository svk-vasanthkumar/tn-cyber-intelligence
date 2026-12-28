import type { OfficerRole } from '../../../types/domain/models'
import { ApiError } from '../errors'

export const SUPPORTED_BACKEND_ROLES: readonly OfficerRole[] = [
  'administrator',
  'investigator',
  'reviewer',
  'analyst',
]

/**
 * Matches backend/app/core/security.py Credentials request schema.
 */
export interface BackendLoginRequestDto {
  username: string
  password: string
}

/**
 * Matches backend/app/core/security.py SessionInfo response schema.
 * Note: Backend returns no separate officer display name, department, or numeric ID.
 */
export interface BackendSessionInfoDto {
  access_token: string
  token_type: 'bearer'
  expires_at: string
  role: OfficerRole
}

/**
 * Matches backend/app/core/security.py POST /api/v1/auth/logout response.
 */
export interface BackendLogoutResponseDto {
  revoked: boolean
}

export function validateBackendSessionInfoDto(
  value: unknown,
): BackendSessionInfoDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Login response must be a JSON object.',
    )
  }
  const record = value as Record<string, unknown>
  const { access_token, token_type, expires_at, role } = record

  if (typeof access_token !== 'string' || access_token.trim().length < 16) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Login response is missing a valid access token.',
    )
  }
  if (
    typeof token_type !== 'string' ||
    token_type.toLowerCase() !== 'bearer'
  ) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Login response returned an unsupported token type.',
    )
  }
  if (typeof expires_at !== 'string' || !Number.isFinite(Date.parse(expires_at))) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Login response is missing a valid expiration timestamp.',
    )
  }
  if (
    typeof role !== 'string' ||
    !SUPPORTED_BACKEND_ROLES.includes(role as OfficerRole)
  ) {
    throw new ApiError(
      'invalid_response',
      200,
      'forbidden',
      'Login response returned an unsupported officer role.',
    )
  }

  return {
    access_token: access_token.trim(),
    token_type: 'bearer',
    expires_at,
    role: role as OfficerRole,
  }
}

export function validateBackendLogoutResponseDto(
  value: unknown,
): BackendLogoutResponseDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Logout response must be a JSON object.',
    )
  }
  const record = value as Record<string, unknown>
  if (typeof record.revoked !== 'boolean') {
    throw new ApiError(
      'invalid_response',
      200,
      'internal',
      'Logout response is missing revoked flag.',
    )
  }
  return { revoked: record.revoked }
}
