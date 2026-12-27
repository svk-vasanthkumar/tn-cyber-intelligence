import { useEffect, useRef, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { modules, type Module } from '../config/navigation'
import { useAuth } from '../store/auth'
import { remaining } from '../services/mock/session'
import { services, subscribe } from '../services'
import { allows } from '../services/mock/permissions'
import type { OfficerRole } from '../types/domain/models'
import { LoadingSpinner } from '../components/ui/Controls'
import { AccessDeniedPage } from '../pages/WorkspacePages'

function safeDestination(value: unknown, role?: OfficerRole): string {
  if (typeof value !== 'string') return '/dashboard'
  const match = modules.find((module) => module.path === value)
  if (match && (!role || allows(role, match.permission))) return match.path
  if (value === '/notifications') return value
  return '/dashboard'
}

export function AuthBootstrap() {
  const session = useAuth((state) => state.session)
  useEffect(() => {
    const { restore, touch } = useAuth.getState()
    void restore()
    void services.agents.recover()
    const unsub = subscribe(() => {
      if (useAuth.getState().session) void restore()
    })
    const recheck = () => {
      void restore()
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    return () => {
      unsub()
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
    }
  }, [])
  useEffect(() => {
    if (!session) return
    const timer = setTimeout(
      () => {
        const current = useAuth.getState()
        if (
          current.session?.id === session.id &&
          remaining(current.session) <= 0
        )
          current.expire()
      },
      Math.max(0, remaining(session)),
    )
    return () => clearTimeout(timer)
  }, [session])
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
    if (!permitted && officer && logged.current !== location.key) {
      logged.current = location.key
      void services.authentication
        .record('route-denied', module.path)
        .catch(() => undefined)
    }
  }, [permitted, officer, location.key, module.path])
  return permitted ? children : <AccessDeniedPage module={module} />
}
