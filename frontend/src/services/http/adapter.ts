import type { RuntimeConfig } from '../../config/runtime'
import { ServiceError, type Services } from '../contracts/service'
import { ApiSessionManager, apiSession } from './apiSession'
import { createApiClient } from './client'
import {
  validateBackendLogoutResponseDto,
  validateBackendSessionInfoDto,
} from './dto/auth'
import { ApiError } from './errors'
import { mapBackendSessionInfo, type ApiAuthSession } from './mappers/auth'
import { validateBackendHealthDto } from './dto/health'
import { mapBackendHealthDto, type BackendHealthResult } from './mappers/health'
import { nullTokenProvider, type TokenProvider } from './tokenProvider'

function notIntegrated(feature: string): () => Promise<never> {
  return () => Promise.reject(new ServiceError('not_integrated', { feature }))
}

export interface ApiHealthService {
  check(signal?: AbortSignal): Promise<BackendHealthResult>
}

export interface ApiAuthService {
  login(
    username: string,
    password: string,
    signal?: AbortSignal,
  ): Promise<ApiAuthSession>
  logout(tokenOverride?: string | null, signal?: AbortSignal): Promise<boolean>
}

function toServiceError(cause: unknown): ServiceError {
  if (cause instanceof ServiceError) return cause
  if (cause instanceof ApiError) return cause.toServiceError()
  return new ServiceError('internal')
}

export function createApiHealthService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = nullTokenProvider,
): ApiHealthService {
  const client = createApiClient(config, tokenProvider)
  return {
    async check(signal?: AbortSignal): Promise<BackendHealthResult> {
      const started =
        typeof performance !== 'undefined' ? performance.now() : Date.now()
      const raw = await client.get<unknown>('/health', {
        requireAuth: false,
        signal,
        timeoutMs: config.healthTimeoutMs,
      })
      const elapsed =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
        started
      const dto = validateBackendHealthDto(raw)
      return mapBackendHealthDto(dto, elapsed)
    },
  }
}

export function createApiAuthService(
  config: RuntimeConfig,
  sessionManager: ApiSessionManager = apiSession,
): ApiAuthService {
  const client = createApiClient(config, sessionManager)
  let loginInFlight = false

  return {
    async login(
      username: string,
      password: string,
      signal?: AbortSignal,
    ): Promise<ApiAuthSession> {
      const normalized = username.trim()
      if (!normalized || !password) {
        throw new ServiceError('validation')
      }
      if (loginInFlight) {
        throw new ServiceError('conflict')
      }
      loginInFlight = true
      const startEpoch = sessionManager.getEpoch()
      try {
        const raw = await client.post<unknown>(
          '/auth/login',
          { username: normalized, password },
          {
            requireAuth: false,
            signal,
            timeoutMs: config.requestTimeoutMs,
          },
        )
        const dto = validateBackendSessionInfoDto(raw)
        const session = mapBackendSessionInfo(dto, normalized)
        if (session.expiresAtMs <= Date.now()) {
          throw new ApiError(
            'invalid_response',
            401,
            'unauthorised',
            'Server issued an already-expired session token.',
          )
        }
        // Prevent a stale login response from restoring a session after logout/switch.
        if (sessionManager.getEpoch() !== startEpoch) {
          throw new ApiError(
            'cancelled',
            499,
            'cancelled',
            'Login was superseded by a newer session state change.',
          )
        }
        sessionManager.setSession(session)
        return session
      } catch (cause) {
        throw toServiceError(cause)
      } finally {
        loginInFlight = false
      }
    },

    async logout(
      tokenOverride?: string | null,
      signal?: AbortSignal,
    ): Promise<boolean> {
      const token = tokenOverride ?? sessionManager.getToken()
      if (tokenOverride === undefined) {
        sessionManager.clearSession()
      }
      if (!token || !token.trim()) {
        return false
      }
      try {
        const raw = await client.post<unknown>(
          '/auth/logout',
          undefined,
          {
            requireAuth: false,
            headers: { Authorization: `Bearer ${token.trim()}` },
            signal,
            timeoutMs: config.healthTimeoutMs,
          },
        )
        const dto = validateBackendLogoutResponseDto(raw)
        return dto.revoked
      } catch {
        // Local memory state is already cleared; backend token expires naturally if unreachable.
        return false
      }
    },
  }
}

/**
 * Real API adapter foundation for Phase 5.2.
 * Health and authentication are integrated against real FastAPI.
 * Unintegrated business methods reject explicitly with ServiceError('not_integrated') (501).
 * Contains zero mock imports, zero LocalStorage DB reads/writes, and zero silent fallback.
 */
export function createApiServices(
  config: RuntimeConfig,
  sessionManager: ApiSessionManager = apiSession,
): Services {
  const authService = createApiAuthService(config, sessionManager)

  return {
    authentication: {
      current: async () => {
        const active = sessionManager.getSession()
        if (!active) throw new ServiceError('unauthorised')
        return active.officer
      },
      record: async () => undefined,
      demoAccounts: () => [],
      verify: async (username, password) => {
        const session = await authService.login(username, password)
        return {
          officer: session.officer,
          issuedAt: session.issuedAt,
          source: 'api',
        }
      },
    },
    officers: {
      list: notIntegrated('officers.list'),
      get: notIntegrated('officers.get'),
      detail: notIntegrated('officers.detail'),
      create: notIntegrated('officers.create'),
      update: notIntegrated('officers.update'),
      changeRole: notIntegrated('officers.changeRole'),
      resetPassword: notIntegrated('officers.resetPassword'),
      setActive: notIntegrated('officers.setActive'),
    },
    complaints: {
      list: notIntegrated('complaints.list'),
      get: notIntegrated('complaints.get'),
      overview: notIntegrated('complaints.overview'),
      detail: notIntegrated('complaints.detail'),
      create: notIntegrated('complaints.create'),
      update: notIntegrated('complaints.update'),
      bulkImport: notIntegrated('complaints.bulkImport'),
      extract: notIntegrated('complaints.extract'),
      remove: notIntegrated('complaints.remove'),
    },
    indicators: {
      list: notIntegrated('indicators.list'),
      get: notIntegrated('indicators.get'),
      overview: notIntegrated('indicators.overview'),
      detail: notIntegrated('indicators.detail'),
      occurrences: notIntegrated('indicators.occurrences'),
    },
    correlation: {
      list: notIntegrated('correlation.list'),
      get: notIntegrated('correlation.get'),
      overview: notIntegrated('correlation.overview'),
      detail: notIntegrated('correlation.detail'),
      run: notIntegrated('correlation.run'),
      logExport: notIntegrated('correlation.logExport'),
      graph: notIntegrated('correlation.graph'),
    },
    investigations: {
      list: notIntegrated('investigations.list'),
      get: notIntegrated('investigations.get'),
      overview: notIntegrated('investigations.overview'),
      detail: notIntegrated('investigations.detail'),
      start: notIntegrated('investigations.start'),
      execute: notIntegrated('investigations.execute'),
      cancel: notIntegrated('investigations.cancel'),
    },
    agents: {
      list: notIntegrated('agents.list'),
      findings: notIntegrated('agents.findings'),
      monitor: notIntegrated('agents.monitor'),
      workflow: () => [],
      recover: async () => [],
    },
    intelligence: {
      website: notIntegrated('intelligence.website'),
      domain: notIntegrated('intelligence.domain'),
      infrastructure: notIntegrated('intelligence.infrastructure'),
      payment: notIntegrated('intelligence.payment'),
      context: notIntegrated('intelligence.context'),
      overview: notIntegrated('intelligence.overview'),
      result: notIntegrated('intelligence.result'),
    },
    risk: {
      list: notIntegrated('risk.list'),
      get: notIntegrated('risk.get'),
      overview: notIntegrated('risk.overview'),
      detail: notIntegrated('risk.detail'),
    },
    evidence: {
      list: notIntegrated('evidence.list'),
      get: notIntegrated('evidence.get'),
      overview: notIntegrated('evidence.overview'),
      detail: notIntegrated('evidence.detail'),
      verify: notIntegrated('evidence.verify'),
      batchVerify: notIntegrated('evidence.batchVerify'),
      download: notIntegrated('evidence.download'),
    },
    reviews: {
      list: notIntegrated('reviews.list'),
      get: notIntegrated('reviews.get'),
      queue: notIntegrated('reviews.queue'),
      detail: notIntegrated('reviews.detail'),
      history: notIntegrated('reviews.history'),
      submit: notIntegrated('reviews.submit'),
      decide: notIntegrated('reviews.decide'),
    },
    reports: {
      list: notIntegrated('reports.list'),
      get: notIntegrated('reports.get'),
      overview: notIntegrated('reports.overview'),
      generate: notIntegrated('reports.generate'),
    },
    audit: {
      list: notIntegrated('audit.list'),
      all: notIntegrated('audit.all'),
      detail: notIntegrated('audit.detail'),
      logExport: notIntegrated('audit.logExport'),
    },
    notifications: {
      list: notIntegrated('notifications.list'),
      get: notIntegrated('notifications.get'),
      mark: notIntegrated('notifications.mark'),
      markAll: notIntegrated('notifications.markAll'),
      unread: notIntegrated('notifications.unread'),
    },
    dashboard: {
      summary: notIntegrated('dashboard.summary'),
    },
    system: {
      list: notIntegrated('system.list'),
      localAI: notIntegrated('system.localAI'),
      diagnostics: notIntegrated('system.diagnostics'),
    },
    prototype: {
      info: notIntegrated('prototype.info'),
      configure: notIntegrated('prototype.configure'),
      reset: notIntegrated('prototype.reset'),
    },
  }
}
