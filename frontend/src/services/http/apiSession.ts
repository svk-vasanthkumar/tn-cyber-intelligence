import type { TokenProvider } from './tokenProvider'
import type { ApiAuthSession } from './mappers/auth'

/**
 * Authoritative memory-only API authentication token store.
 *
 * Security rationale (Phase 5.2):
 * - Real FastAPI bearer tokens are kept strictly in JavaScript memory (never LocalStorage,
 *   never sessionStorage, never URLs, never exports or diagnostics).
 * - Reloading the browser safely clears the in-memory token and returns the user to /login.
 * - A monotonic sessionEpoch guards against stale 401 responses or stale login completions
 *   affecting a newer authenticated session or a logged-out user.
 */
export class ApiSessionManager implements TokenProvider {
  private current: ApiAuthSession | null = null
  private epoch = 0
  private unauthorizedHandler: ((status: number) => void) | null = null

  setUnauthorizedHandler(handler: ((status: number) => void) | null) {
    this.unauthorizedHandler = handler
  }

  getEpoch(): number {
    return this.epoch
  }

  advanceEpoch(): number {
    this.epoch++
    return this.epoch
  }

  getSession(): ApiAuthSession | null {
    if (!this.current) return null
    if (this.isExpired()) {
      return null
    }
    return this.current
  }

  getToken(): string | null {
    const active = this.getSession()
    return active ? active.accessToken : null
  }

  remainingMs(now = Date.now()): number {
    if (!this.current) return 0
    return this.current.expiresAtMs - now
  }

  isExpired(now = Date.now()): boolean {
    if (!this.current) return true
    return this.current.expiresAtMs <= now
  }

  setSession(session: ApiAuthSession): number {
    this.current = session
    this.epoch++
    return this.epoch
  }

  clearSession(): number {
    this.current = null
    this.epoch++
    return this.epoch
  }

  onUnauthorized(status: number, requestEpoch?: number): void {
    if (status !== 401) return
    if (!this.current) return
    // Ignore stale 401 responses belonging to an earlier session epoch.
    if (requestEpoch !== undefined && requestEpoch !== this.epoch) return
    this.clearSession()
    this.unauthorizedHandler?.(401)
  }
}

export const apiSession = new ApiSessionManager()
