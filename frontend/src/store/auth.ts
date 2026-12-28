import { create } from 'zustand'
import type { Officer } from '../types/domain/models'
import type { AuthEvent } from '../services/contracts/service'
import { ServiceError } from '../services/contracts/service'
import { apiAuth, apiSession, dataSource, services } from '../services'
import {
  readSession,
  remaining,
  sessionKey,
  type SessionRecord,
} from '../services/mock/session'

type EndReason = 'expired' | 'invalid-session'
interface AuthState {
  status: 'initializing' | 'guest' | 'authenticated'
  session: SessionRecord | null
  officer: Officer | null
  reason: EndReason | null
  signingIn: boolean
  apiExpiresAt: string | null
  apiExpiresAtMs: number | null
  restore(): Promise<void>
  login(
    username: string,
    password: string,
    recovery?: boolean,
  ): Promise<Officer>
  logout(switchAccount?: boolean): void
  expire(): void
  touch(): void
}

function audit(event: AuthEvent) {
  if (dataSource === 'api') return
  void services.authentication.record(event).catch(() => undefined)
}
function clearStorage() {
  if (dataSource === 'api') return
  try {
    sessionStorage.removeItem(sessionKey)
  } catch {
    /* Storage may be blocked. */
  }
}
function save(session: SessionRecord) {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify(session))
  } catch {
    throw new ServiceError('unavailable')
  }
}
let restoring: Promise<void> | null = null

export const useAuth = create<AuthState>((set, get) => {
  function endMock(reason: EndReason | null, event: AuthEvent) {
    audit(event)
    clearStorage()
    set({
      status: 'guest',
      session: null,
      officer: null,
      reason,
      signingIn: false,
      apiExpiresAt: null,
      apiExpiresAtMs: null,
    })
  }

  function endApi(reason: EndReason | null, revokeOnServer: boolean) {
    const token = apiSession.getToken()
    apiSession.clearSession()
    set({
      status: 'guest',
      session: null,
      officer: null,
      reason,
      signingIn: false,
      apiExpiresAt: null,
      apiExpiresAtMs: null,
    })
    if (revokeOnServer && token) {
      void apiAuth.logout(token).catch(() => undefined)
    }
  }

  if (dataSource === 'api') {
    apiSession.setUnauthorizedHandler(() => {
      endApi('expired', false)
    })
  }

  async function restore() {
    if (dataSource === 'api') {
      const active = apiSession.getSession()
      if (!active) {
        const current = get()
        if (current.status === 'authenticated') {
          endApi('expired', false)
        } else if (current.status === 'initializing') {
          set({ status: 'guest' })
        }
        return
      }
      if (apiSession.isExpired()) {
        endApi('expired', false)
        return
      }
      set({
        status: 'authenticated',
        officer: active.officer,
        apiExpiresAt: active.expiresAt,
        apiExpiresAtMs: active.expiresAtMs,
        reason: null,
      })
      return
    }

    const previous = get()
    const record = readSession()
    if (!record) {
      if (previous.session) endMock('invalid-session', 'invalid-session')
      else if (previous.status === 'initializing') set({ status: 'guest' })
      return
    }
    if (
      record === 'invalid' ||
      (previous.session && previous.session.id !== record.id)
    ) {
      endMock('invalid-session', 'invalid-session')
      return
    }
    if (remaining(record) <= 0) {
      endMock('expired', 'expired')
      return
    }
    try {
      const officer = await services.authentication.current()
      const current = readSession()
      if (!current || current === 'invalid' || current.id !== record.id) return
      if (remaining(current) <= 0) {
        endMock('expired', 'expired')
        return
      }
      set({ status: 'authenticated', session: current, officer, reason: null })
    } catch {
      const current = readSession()
      if (current && current !== 'invalid' && current.id === record.id)
        endMock('invalid-session', 'invalid-session')
    }
  }

  return {
    status: 'initializing',
    session: null,
    officer: null,
    reason: null,
    signingIn: false,
    apiExpiresAt: null,
    apiExpiresAtMs: null,
    restore() {
      restoring ??= restore().finally(() => {
        restoring = null
      })
      return restoring
    },
    async login(username, password, recovery = false) {
      if (get().signingIn || get().status !== 'guest')
        throw new ServiceError('conflict')
      set({ signingIn: true })
      try {
        if (dataSource === 'api') {
          const apiResult = await apiAuth.login(username, password)
          set({
            status: 'authenticated',
            session: null,
            officer: apiResult.officer,
            reason: null,
            apiExpiresAt: apiResult.expiresAt,
            apiExpiresAtMs: apiResult.expiresAtMs,
          })
          return apiResult.officer
        }

        const result = await services.authentication.verify(
          username,
          password,
          recovery,
        )
        const now = Date.now()
        const session: SessionRecord = {
          id: crypto.randomUUID(),
          officerId: result.officer.id,
          createdAt: now,
          lastActivityAt: now,
          accountVersion: result.officer.sessionVersion ?? 0,
        }
        save(session)
        let officer: Officer
        try {
          officer = await services.authentication.current()
        } catch (error) {
          clearStorage()
          throw error
        }
        set({
          status: 'authenticated',
          session,
          officer,
          reason: null,
          apiExpiresAt: null,
          apiExpiresAtMs: null,
        })
        return officer
      } finally {
        set({ signingIn: false })
      }
    },
    logout(switchAccount = false) {
      if (dataSource === 'api') {
        endApi(null, true)
        return
      }
      const record = get().session
      if (record) endMock(null, switchAccount ? 'switch-account' : 'logout')
    },
    expire() {
      if (dataSource === 'api') {
        endApi('expired', false)
        return
      }
      const record = get().session
      if (record) endMock('expired', 'expired')
    },
    touch() {
      // In API mode, backend token expiration is authoritative; never extend via client activity.
      if (dataSource === 'api') return
      const record = get().session
      if (!record) return
      const now = Date.now()
      if (remaining(record, now) <= 0) {
        endMock('expired', 'expired')
        return
      }
      if (now - record.lastActivityAt < 30_000) return
      const next = { ...record, lastActivityAt: now }
      try {
        save(next)
        set({ session: next })
      } catch {
        endMock('invalid-session', 'invalid-session')
      }
    },
  }
})
