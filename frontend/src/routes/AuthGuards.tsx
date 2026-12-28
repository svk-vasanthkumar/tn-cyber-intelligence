import { useEffect, useRef, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { modules, type Module } from '../config/navigation'
import { useAuth } from '../store/auth'
import { remaining } from '../services/mock/session'
import { apiSession, dataSource, services, subscribe } from '../services'
import { allows } from '../services/mock/permissions'
import type { OfficerRole } from '../types/domain/models'
import { LoadingSpinner } from '../components/ui/Controls'
import { AccessDeniedPage } from '../pages/WorkspacePages'

const MAX_TIMEOUT_MS = 2_147_483_647

/**
 * Accept only approved internal application destinations.
 * Rejects external URLs, protocol-relative URLs, backslash bypasses, and encoded schemes.
 */
function safeDestination(value: unknown, role?: OfficerRole): string {
  if (typeof value !== 'string') return '/dashboard'
  const trimmed = value.trim()
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    /%2f|%5c|:/i.test(trimmed)
  ) {
    return '/dashboard'
  }
  const match = modules.find((module) => module.path === trimmed)
  if (match && (!role || allows(role, match.permission))) return match.path
  if (trimmed === '/connection') return trimmed
  if (trimmed === '/notifications' && dataSource !== 'api') return trimmed
  return '/dashboard'
}

export function AuthBootstrap() {
  const session = useAuth((state) => state.session)
  const apiExpiresAtMs = useAuth((state) => state.apiExpiresAtMs)
  const status = useAuth((state) => state.status)

  useEffect(() => {
    const { restore, touch } = useAuth.getState()
    void restore()
    if (dataSource !== 'api') {
      void services.agents.recover()
    }
    const unsub = subscribe(() => {
      if (dataSource !== 'api' && useAuth.getState().session) void restore()
    })
    const recheck = () => {
      if (dataSource === 'api') {
        if (useAuth.getState().status === 'authenticated' && apiSession.isExpired()) {
          useAuth.getState().expire()
        }
        return
      }
      void restore()
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    if (dataSource !== 'api') {
      window.addEventListener('pointerdown', touch)
      window.addEventListener('keydown', touch)
    }
    return () => {
      unsub()
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
      if (dataSource !== 'api') {
        window.removeEventListener('pointerdown', touch)
        window.removeEventListener('keydown', touch)
      }
    }
  }, [])

  // Mock session inactivity/lifetime expiry timer
  useEffect(() => {
    if (dataSource === 'api' || !session) return
    const wait = Math.max(0, Math.min(remaining(session), MAX_TIMEOUT_MS))
    const timer = setTimeout(() => {
      const current = useAuth.getState()
      if (
        current.session?.id === session.id &&
        remaining(current.session) <= 0
      ) {
        current.expire()
      }
    }, wait)
    return () => clearTimeout(timer)
  }, [session])

  // Real API bearer token expiry timer (safe chunking avoids 32-bit timer overflow)
  useEffect(() => {
    if (dataSource !== 'api' || status !== 'authenticated' || !apiExpiresAtMs) {
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    function schedule() {
      const left = apiSession.remainingMs()
      if (left <= 0) {
        useAuth.getState().expire()
        return
      }
      timer = setTimeout(schedule, Math.min(left, MAX_TIMEOUT_MS))
    }
    schedule()
    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [status, apiExpiresAtMs])

  return <Outlet />
}

export function RequireAuth() {
  const { status, reason } = useAuth()
  const location = useLocation()
  if (status === 'initializing')
    return (
      <main className="frame">
        <LoadingSpinner />
      </main>
    )
  if (status === 'guest')
    return (
      <Navigate
        replace
        to={reason === 'expired' ? '/session-expired' : '/login'}
        state={{
          from: safeDestination(location.pathname),
          invalid: reason === 'invalid-session',
        }}
      />
    )
  return <Outlet />
}

export function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const { status, officer } = useAuth()
  const location = useLocation()
  if (status === 'initializing')
    return (
      <main className="frame">
        <LoadingSpinner />
      </main>
    )
  if (officer)
    return (
      <Navigate
        replace
        to={safeDestination(location.state?.from, officer.role)}
      />
    )
  return children
}

export function RequirePermission({
  module,
  children,
}: {
  module: Module
  children: ReactNode
}) {
  const officer = useAuth((state) => state.officer)
  const location = useLocation()
  const permitted = !!officer && allows(officer.role, module.permission)
  const logged = useRef('')
  useEffect(() => {
    if (
      dataSource !== 'api' &&
      !permitted &&
      officer &&
      logged.current !== location.key
    ) {
      logged.current = location.key
      void services.authentication
        .record('route-denied', module.path)
        .catch(() => undefined)
    }
  }, [permitted, officer, location.key, module.path])
  return permitted ? children : <AccessDeniedPage module={module} />
}
