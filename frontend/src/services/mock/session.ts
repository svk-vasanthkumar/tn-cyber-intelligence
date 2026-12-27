import type { Id } from '../../types/domain/models'

export const sessionPolicy = {
  inactivityMs: 30 * 60_000,
  lifetimeMs: 8 * 60 * 60_000,
}
export const sessionKey = 'tnci.mock.session'
export interface SessionRecord {
  id: string
  officerId: Id
  createdAt: number
  lastActivityAt: number
  accountVersion?: number
}

export function readSession(): SessionRecord | 'invalid' | null {
  try {
    const raw = sessionStorage.getItem(sessionKey)
    if (raw === null) return null
    const value = JSON.parse(raw)
    const now = Date.now()
    if (
      !value ||
      typeof value.id !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value.id) ||
      typeof value.officerId !== 'string' ||
      !value.officerId ||
      !Number.isSafeInteger(value.createdAt) ||
      !Number.isSafeInteger(value.lastActivityAt) ||
      value.createdAt <= 0 ||
      value.createdAt > value.lastActivityAt ||
      value.lastActivityAt > now ||
      (value.accountVersion !== undefined &&
        (!Number.isSafeInteger(value.accountVersion) ||
          value.accountVersion < 0))
    )
      return 'invalid'
    const record: SessionRecord = {
      id: value.id,
      officerId: value.officerId,
      createdAt: value.createdAt,
      lastActivityAt: value.lastActivityAt,
    }
    if (value.accountVersion !== undefined) {
      record.accountVersion = value.accountVersion
    }
    return record
  } catch {
    return 'invalid'
  }
}

export function remaining(session: SessionRecord, now = Date.now()) {
  return (
    Math.min(
      session.createdAt + sessionPolicy.lifetimeMs,
      session.lastActivityAt + sessionPolicy.inactivityMs,
    ) - now
  )
}
