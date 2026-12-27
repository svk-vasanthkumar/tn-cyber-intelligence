import type { Officer, OfficerRole } from '../../../types/domain/models'
import { ServiceError } from '../../contracts/service'

export const SUPPORTED_ROLES: readonly OfficerRole[] = [
  'administrator',
  'investigator',
  'reviewer',
  'analyst',
]

/**
 * Aligned with backend/app/core/security.py Username and NewOfficer rules.
 */
export const OFFICER_LIMITS = {
  usernameMin: 3,
  usernameMax: 64,
  usernamePattern: /^[a-z0-9_.-]{3,64}$/,
  nameMin: 1,
  nameMax: 100,
  passwordMin: 14,
  passwordMax: 256,
} as const

export function normalizeUsername(raw: string): string {
  return String(raw ?? '').trim().toLowerCase()
}

export function validateUsername(raw: string): string {
  const normalized = normalizeUsername(raw)
  if (!OFFICER_LIMITS.usernamePattern.test(normalized)) {
    throw new ServiceError('validation', { username: 'format' })
  }
  return normalized
}

export function validateDisplayName(raw: string): string {
  const name = String(raw ?? '').trim()
  if (name.length < OFFICER_LIMITS.nameMin || name.length > OFFICER_LIMITS.nameMax) {
    throw new ServiceError('validation', { name: 'length' })
  }
  return name
}

export function validateOfficerRole(raw: unknown): OfficerRole {
  if (
    typeof raw !== 'string' ||
    !SUPPORTED_ROLES.includes(raw as OfficerRole)
  ) {
    throw new ServiceError('validation', { role: 'invalid' })
  }
  return raw as OfficerRole
}

export function validatePassword(
  password: string,
  confirmPassword?: string,
): string {
  if (
    typeof password !== 'string' ||
    password.trim().length < OFFICER_LIMITS.passwordMin ||
    password.length > OFFICER_LIMITS.passwordMax
  ) {
    throw new ServiceError('validation', { password: 'length' })
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new ServiceError('validation', { confirmPassword: 'mismatch' })
  }
  return password
}

/**
 * Strip all credential derivation metadata before returning an officer to any UI caller or export.
 */
export function toPublicOfficer(officer: Officer): Officer {
  const publicView: Officer = {
    id: officer.id,
    username: officer.username,
    name: officer.name,
    role: officer.role,
    active: officer.active,
  }
  if (officer.createdAt !== undefined) publicView.createdAt = officer.createdAt
  if (officer.updatedAt !== undefined) publicView.updatedAt = officer.updatedAt
  if (officer.sessionVersion !== undefined)
    publicView.sessionVersion = officer.sessionVersion
  if (officer.credentialUpdatedAt !== undefined)
    publicView.credentialUpdatedAt = officer.credentialUpdatedAt
  return publicView
}
