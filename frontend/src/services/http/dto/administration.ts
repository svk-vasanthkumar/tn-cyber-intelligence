import { SUPPORTED_BACKEND_ROLES } from './auth'
import type { OfficerRole } from '../../../types/domain/models'
import { ApiError } from '../errors'

export function invalidAdministrationResponse(): never {
  throw new ApiError('invalid_response', 200, 'internal', 'Invalid administration response.')
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return invalidAdministrationResponse()
  }
  return value as Record<string, unknown>
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : invalidAdministrationResponse()
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    return invalidAdministrationResponse()
  }
  return value
}

function counts(value: unknown): Record<string, number> {
  return Object.fromEntries(Object.entries(record(value)).map(([key, n]) => [key, count(n)]))
}

export const officerUsernamePattern = /^[A-Za-z0-9_.-]{3,64}$/

export function validateOfficer(value: unknown) {
  const { username, role } = record(value)
  if (!officerUsernamePattern.test(string(username)) ||
      !SUPPORTED_BACKEND_ROLES.includes(role as OfficerRole)) {
    return invalidAdministrationResponse()
  }
  return { username: string(username), role: role as OfficerRole }
}

export function validateOfficerSummary(value: unknown) {
  const row = record(value)
  const username = string(row.username)
  const role = row.role
  if (
    !officerUsernamePattern.test(username) ||
    !SUPPORTED_BACKEND_ROLES.includes(role as OfficerRole) ||
    typeof row.active !== 'boolean'
  ) {
    return invalidAdministrationResponse()
  }
  const activeSessions =
    row.active_sessions === undefined ? 0 : count(row.active_sessions)
  return {
    username,
    role: role as OfficerRole,
    active: row.active,
    activeSessions,
  }
}

export function validateOfficerList(value: unknown) {
  const row = record(value)
  if (!Array.isArray(row.items)) return invalidAdministrationResponse()
  return {
    total: count(row.total),
    activeAdmins: count(row.active_admins),
    items: row.items.map(validateOfficerSummary),
  }
}

export function validatePasswordResetResult(value: unknown) {
  const row = record(value)
  const username = string(row.username)
  if (!officerUsernamePattern.test(username)) return invalidAdministrationResponse()
  return {
    username,
    sessionsRevoked: count(row.sessions_revoked),
  }
}

export function validateAuditPage(value: unknown) {
  if (!Array.isArray(value)) return invalidAdministrationResponse()
  return value.map((item: unknown) => {
    const row = record(item)
    const id = count(row.id)
    const created_at = string(row.created_at)
    if (id === 0 || !/^\d{4}-\d{2}-\d{2}T/.test(created_at) ||
        !Number.isFinite(Date.parse(created_at))) return invalidAdministrationResponse()
    return { id, created_at, actor: string(row.actor), action: string(row.action), target: string(row.target) }
  })
}

export function validateDashboard(value: unknown) {
  const row = record(value)
  const ollama = record(row.ollama)
  if (typeof ollama.available !== 'boolean') return invalidAdministrationResponse()
  return {
    total_complaints: count(row.total_complaints),
    pending: count(row.pending),
    processed: count(row.processed),
    total_indicators: count(row.total_indicators),
    indicator_types: counts(row.indicator_types),
    investigations: counts(row.investigations),
    active: count(row.active),
    completed: count(row.completed),
    failed: count(row.failed),
    review_queue: count(row.review_queue),
    risk_levels: counts(row.risk_levels),
    agents: counts(row.agents),
    evidence_types: counts(row.evidence_types),
    evidence_bytes: count(row.evidence_bytes),
    categories: counts(row.categories),
    complaint_trend: counts(row.complaint_trend),
    investigation_trend: counts(row.investigation_trend),
    database: string(row.database),
    ollama: {
      model: string(ollama.model),
      available: ollama.available,
      mode: string(ollama.mode),
      reason: ollama.reason == null ? ollama.reason as null | undefined : string(ollama.reason),
    },
  }
}
