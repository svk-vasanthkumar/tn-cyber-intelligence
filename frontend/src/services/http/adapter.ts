import type { RuntimeConfig } from '../../config/runtime'
import { ServiceError, type Services } from '../contracts/service'
import { createApiClient } from './client'
import { validateBackendHealthDto } from './dto/health'
import { mapBackendHealthDto, type BackendHealthResult } from './mappers/health'
import { nullTokenProvider, type TokenProvider } from './tokenProvider'

function notIntegrated(feature: string): () => Promise<never> {
  return () => Promise.reject(new ServiceError('not_integrated', { feature }))
}

export interface ApiHealthService {
  check(signal?: AbortSignal): Promise<BackendHealthResult>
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

/**
 * Real API adapter foundation for Phase 5.1.
 * Contains zero mock imports, zero LocalStorage DB reads/writes, and zero silent fallback.
 * Unintegrated domain methods reject explicitly with ServiceError('not_integrated') (501).
 */
export function createApiServices(
  _config: RuntimeConfig,
  _tokenProvider: TokenProvider = nullTokenProvider,
): Services {
  void _config
  void _tokenProvider
  return {
    authentication: {
      current: notIntegrated('authentication.current'),
      record: notIntegrated('authentication.record'),
      demoAccounts: () => [],
      verify: notIntegrated('authentication.verify'),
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
