import { create } from 'zustand'
import type { Officer } from '../types/domain/models'
import type { AuthEvent } from '../services/contracts/service'
import { ServiceError } from '../services/contracts/service'
import { services } from '../services'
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
  void services.authentication.record(event).catch(() => undefined)
}
function clearStorage() {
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
  function end(reason: EndReason | null, event: AuthEvent) {
    audit(event)
    clearStorage()
    set({
      status: 'guest',
      session: null,
      officer: null,
      reason,
      signingIn: false,
    })
  }
  async function restore() {
    const previous = get()
    const record = readSession()
    if (!record) {
      if (previous.session) end('invalid-session', 'invalid-session')
      else if (previous.status === 'initializing') set({ status: 'guest' })
      return
    }
    if (
      record === 'invalid' ||
      (previous.session && previous.session.id !== record.id)
    ) {
      end('invalid-session', 'invalid-session')
      return
    }
    if (remaining(record) <= 0) {
      end('expired', 'expired')
      return
    }
    try {
      const officer = await services.authentication.current()
      const current = readSession()
      if (!current || current === 'invalid' || current.id !== record.id) return
      if (remaining(current) <= 0) {
        end('expired', 'expired')
        return
      }
      set({ status: 'authenticated', session: current, officer, reason: null })
    } catch {
      const current = readSession()
      if (current && current !== 'invalid' && current.id === record.id)
        end('invalid-session', 'invalid-session')
    }
  }
  return {
    status: 'initializing',
    session: null,
    officer: null,
    reason: null,
    signingIn: false,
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
        // Recheck current account state before allowing protected content to mount.
        let officer: Officer
        try {
          officer = await services.authentication.current()
        } catch (error) {
          clearStorage()
          throw error
        }
        set({ status: 'authenticated', session, officer, reason: null })
        return officer
      } finally {
        set({ signingIn: false })
      }
    },
    logout(switchAccount = false) {
      const record = get().session
      if (record) end(null, switchAccount ? 'switch-account' : 'logout')
    },
    expire() {
      const record = get().session
      if (record) end('expired', 'expired')
    },
    touch() {
      const record = get().session
      if (!record) return
      const now = Date.now()
      if (remaining(record, now) <= 0) {
        end('expired', 'expired')
        return
      }
      if (now - record.lastActivityAt < 30_000) return
      const next = { ...record, lastActivityAt: now }
      try {
        save(next)
        set({ session: next })
      } catch {
        end('invalid-session', 'invalid-session')
      }
    },
  }
})
