import type { RuntimeConfig } from '../../config/runtime'
import { ServiceError, type Services } from '../contracts/service'
import { ApiSessionManager, apiSession } from './apiSession'
import { createApiClient } from './client'
import {
  validateAuditPage,
  validateDashboard,
  validateOfficer,
  validateOfficerList,
  validateOfficerSummary,
  validatePasswordResetResult,
} from './dto/administration'
import { mapAuditEvent, mapDashboard } from './mappers/administration'
import type { OfficerRole } from '../../types/domain/models'
import {
  validateBackendLogoutResponseDto,
  validateBackendSessionInfoDto,
} from './dto/auth'
import { ApiError } from './errors'
import { mapBackendSessionInfo, type ApiAuthSession } from './mappers/auth'
import {
  validateBackendComplaintDto,
  validateBackendComplaintListDto,
} from './dto/complaints'
import {
  validateBackendUploadPreviewResponseDto,
  validateBackendUploadResponseDto,
} from './dto/uploads'
import {
  validateBackendExtractionResponseDto,
  validateBackendIndicatorListDto,
} from './dto/indicators'
import {
  validateBackendBulkExtractionResponseDto,
  validateBackendClusterResponseDto,
  validateBackendCorrelationResponseDto,
  validateBackendGraphResponseDto,
} from './dto/correlation'
import {
  mapBackendComplaintDto,
  mapBackendComplaintListDto,
  type ApiComplaint,
  type ApiComplaintCreateInput,
  type ApiComplaintPage,
} from './mappers/complaints'
import {
  API_UPLOAD_LIMITS,
  mapBackendUploadPreviewResponseDto,
  mapBackendUploadResponseDto,
  type ApiUploadPreview,
  type ApiUploadResult,
} from './mappers/uploads'
import {
  mapBackendExtractionResponseDto,
  mapBackendIndicatorListDto,
  type ApiExtractionResult,
  type ApiIndicatorPage,
} from './mappers/indicators'
import {
  mapBackendBulkExtractionResponseDto,
  mapBackendClusterResponseDto,
  mapBackendCorrelationResponseDto,
  mapBackendGraphResponseDto,
  type ApiBulkExtractionResult,
  type ApiClusterResult,
  type ApiCorrelationResult,
  type ApiGraphSnapshot,
} from './mappers/correlation'
import {
  validateBackendInvestigationPageDto,
  validateBackendInvestigationStatusDto,
} from './dto/investigations'
import { validateBackendAgentExecutionListDto } from './dto/agents'
import { validateBackendInvestigationResultsDto } from './dto/investigationResults'
import {
  mapBackendInvestigationPageDto,
  mapBackendInvestigationStatusDto,
  type ApiInvestigation,
  type ApiInvestigationPage,
  type ApiStartInvestigationInput,
} from './mappers/investigations'
import {
  mapBackendAgentExecutionDto,
  type ApiAgentExecution,
} from './mappers/agents'
import {
  mapBackendInvestigationResultsDto,
  type ApiInvestigationResultsSummary,
} from './mappers/investigationResults'
import {
  validateBackendRiskHistoryDto,
} from './dto/risk'
import {
  validateBackendEvidenceListDto,
  validateBackendEvidenceMetadataDto,
  validateBackendEvidenceVerifyDto,
} from './dto/evidence'
import { validateBackendReviewVerdictDto } from './dto/reviews'
import { validateBackendReportExportDto } from './dto/reports'
import type { ApiSpecialistBundle } from './dto/specialists'
import {
  mapBackendRiskHistoryDto,
  type ApiRiskHistoryEntry,
} from './mappers/risk'
import {
  mapBackendEvidenceMetadataDto,
  mapBackendEvidenceVerifyDto,
  type ApiEvidenceMetadata,
  type ApiEvidenceVerifyResult,
} from './mappers/evidence'
import {
  buildBackendReviewDecisionRequest,
  mapBackendReviewVerdictDto,
  type ApiReviewDecisionInput,
  type ApiReviewVerdict,
} from './mappers/reviews'
import {
  isPdfMagicHeader,
  mapBackendReportExportDto,
  type ApiReportExport,
} from './mappers/reports'
import { mapSpecialistBundleFromResults } from './mappers/specialists'
import { validateBackendHealthDto } from './dto/health'
import { mapBackendHealthDto, type BackendHealthResult } from './mappers/health'
import { nullTokenProvider, type TokenProvider } from './tokenProvider'

const LONG_MUTATION_TIMEOUT_MS = 60_000

async function administrationResponse(
  tokenProvider: TokenProvider,
  request: () => Promise<unknown>,
) {
  const epoch = tokenProvider.getEpoch?.()
  const response = await request()
  if (tokenProvider.getEpoch?.() !== epoch) {
    throw new ApiError('cancelled', 0, 'cancelled', 'The active officer session changed.')
  }
  return response
}

export interface ApiOfficerSummary {
  username: string
  role: OfficerRole
  active: boolean
  activeSessions: number
}

export interface ApiOfficerList {
  total: number
  activeAdmins: number
  items: ApiOfficerSummary[]
}

export function createApiOfficersService(config: RuntimeConfig, tokenProvider: TokenProvider = apiSession) {
  const client = createApiClient(config, tokenProvider)
  return {
    async list(
      params: { q?: string; role?: OfficerRole; active?: boolean; skip?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<ApiOfficerList> {
      const response = await administrationResponse(tokenProvider, () =>
        client.get('/auth/officers', {
          query: {
            q: params.q?.trim() || undefined,
            role: params.role || undefined,
            active: params.active === undefined ? undefined : String(params.active),
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
      return validateOfficerList(response)
    },
    async get(username: string, signal?: AbortSignal): Promise<ApiOfficerSummary> {
      const response = await administrationResponse(tokenProvider, () =>
        client.get(`/auth/officers/${encodeURIComponent(username)}`, { signal }),
      )
      return validateOfficerSummary(response)
    },
    async create(input: { username: string; password: string; role: OfficerRole }, signal?: AbortSignal) {
      const { username, password, role } = input
      const response = await administrationResponse(tokenProvider, () =>
        client.post('/auth/officers', { username, password, role }, { signal }))
      const officer = validateOfficer(response)
      if (officer.username !== username || officer.role !== role) {
        throw new ApiError('invalid_response', 201, 'internal', 'Unexpected created officer.')
      }
      return officer
    },
    async update(
      username: string,
      input: { role?: OfficerRole; active?: boolean },
      signal?: AbortSignal,
    ): Promise<ApiOfficerSummary> {
      const response = await administrationResponse(tokenProvider, () =>
        client.patch(`/auth/officers/${encodeURIComponent(username)}`, input, { signal }),
      )
      return validateOfficerSummary(response)
    },
    async resetPassword(username: string, password: string, signal?: AbortSignal) {
      const response = await administrationResponse(tokenProvider, () =>
        client.post(`/auth/officers/${encodeURIComponent(username)}/reset-password`, { password }, { signal }),
      )
      return validatePasswordResetResult(response)
    },
  }
}

export function createApiAuditService(config: RuntimeConfig, tokenProvider: TokenProvider = apiSession) {
  const client = createApiClient(config, tokenProvider)
  return {
    async list(skip = 0, limit = 50, signal?: AbortSignal) {
      const response = await administrationResponse(tokenProvider, () =>
        client.get('/audit', { query: { skip, limit }, signal }))
      return validateAuditPage(response).map(mapAuditEvent)
    },
  }
}

export function createApiDashboardService(config: RuntimeConfig, tokenProvider: TokenProvider = apiSession) {
  const client = createApiClient(config, tokenProvider)
  return {
    async summary(since?: string, signal?: AbortSignal) {
      const response = await administrationResponse(tokenProvider, () =>
        client.get('/dashboard', { query: { since }, signal }))
      return mapDashboard(validateDashboard(response))
    },
  }
}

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

export interface ApiComplaintsService {
  list(params?: {
    skip?: number
    limit?: number
    q?: string
    signal?: AbortSignal
  }): Promise<ApiComplaintPage>
  get(id: number, signal?: AbortSignal): Promise<ApiComplaint>
  create(
    input: ApiComplaintCreateInput,
    signal?: AbortSignal,
  ): Promise<ApiComplaint>
}

export interface ApiUploadsService {
  previewComplaints(
    file: File,
    signal?: AbortSignal,
  ): Promise<ApiUploadPreview>
  uploadComplaints(
    file: File,
    signal?: AbortSignal,
  ): Promise<ApiUploadResult>
}

export interface ApiIndicatorsService {
  list(params?: {
    skip?: number
    limit?: number
    indicatorType?: string
    complaintId?: number
    signal?: AbortSignal
  }): Promise<ApiIndicatorPage>
  extract(
    complaintId: number,
    signal?: AbortSignal,
  ): Promise<ApiExtractionResult>
}

export interface ApiCorrelationService {
  extractPending(
    limit?: number,
    signal?: AbortSignal,
  ): Promise<ApiBulkExtractionResult>
  sharedIndicators(params?: {
    minComplaints?: number
    indicatorType?: string
    signal?: AbortSignal
  }): Promise<ApiCorrelationResult>
  clusters(params?: {
    minComplaints?: number
    signal?: AbortSignal
  }): Promise<ApiClusterResult>
  graph(params?: {
    minComplaints?: number
    limit?: number
    signal?: AbortSignal
  }): Promise<ApiGraphSnapshot>
}

export interface ApiInvestigationsService {
  list(params?: {
    status?: string
    reviewQueue?: boolean
    order?: 'asc' | 'desc'
    complaintId?: number
    skip?: number
    limit?: number
    signal?: AbortSignal
  }): Promise<ApiInvestigationPage>
  create(
    input: ApiStartInvestigationInput,
    signal?: AbortSignal,
  ): Promise<ApiInvestigation>
  get(uid: string, signal?: AbortSignal): Promise<ApiInvestigation>
  cancel(uid: string, signal?: AbortSignal): Promise<ApiInvestigation>
}

export interface ApiAgentsService {
  list(uid: string, signal?: AbortSignal): Promise<ApiAgentExecution[]>
}

export interface ApiInvestigationResultsService {
  get(uid: string, signal?: AbortSignal): Promise<ApiInvestigationResultsSummary>
  getSpecialists(uid: string, signal?: AbortSignal): Promise<ApiSpecialistBundle>
}

export interface ApiRiskService {
  history(complaintId: number, signal?: AbortSignal): Promise<ApiRiskHistoryEntry[]>
}

export const EVIDENCE_UPLOAD_LIMIT = 4 * 1024 * 1024
export const EVIDENCE_UPLOAD_KINDS = ['synthetic_html', 'authorized_screenshot', 'json'] as const
export type EvidenceUploadKind = typeof EVIDENCE_UPLOAD_KINDS[number]

export interface ApiEvidenceService {
  upload(uid: string, kind: EvidenceUploadKind, source: string, file: Blob, signal?: AbortSignal): Promise<ApiEvidenceMetadata>
  list(uid: string, signal?: AbortSignal): Promise<ApiEvidenceMetadata[]>
  verify(evidenceId: string, signal?: AbortSignal): Promise<ApiEvidenceVerifyResult>
  download(evidenceId: string, signal?: AbortSignal): Promise<Blob>
}

export interface ApiReviewsService {
  decide(
    uid: string,
    input: ApiReviewDecisionInput,
    signal?: AbortSignal,
  ): Promise<ApiReviewVerdict>
}

export interface ApiReportsService {
  getJson(uid: string, signal?: AbortSignal): Promise<ApiReportExport>
  downloadPdf(uid: string, signal?: AbortSignal): Promise<Blob>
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

export function createApiComplaintsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiComplaintsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async list({ skip = 0, limit = 25, q, signal } = {}): Promise<ApiComplaintPage> {
      const safeSkip = Math.max(0, Math.floor(skip))
      const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)))
      try {
        const raw = await client.get<unknown>('/complaints/', {
          query: {
            skip: safeSkip,
            limit: safeLimit,
            q: q?.trim() || undefined,
          },
          signal,
        })
        const dto = validateBackendComplaintListDto(raw)
        return mapBackendComplaintListDto(dto, safeSkip, safeLimit)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async get(id: number, signal?: AbortSignal): Promise<ApiComplaint> {
      if (!Number.isInteger(id) || id < 1) {
        throw new ServiceError('validation', { complaintId: 'invalid' })
      }
      try {
        const raw = await client.get<unknown>(`/complaints/${id}`, { signal })
        const dto = validateBackendComplaintDto(raw)
        return mapBackendComplaintDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async create(
      input: ApiComplaintCreateInput,
      signal?: AbortSignal,
    ): Promise<ApiComplaint> {
      const complaintRef = input.complaintRef.trim()
      const description = input.description
      const source = (input.source ?? 'manual').trim() || 'manual'
      const category = input.category?.trim() ? input.category.trim() : null
      if (!complaintRef || complaintRef.length > 100) {
        throw new ServiceError('validation', { complaint_ref: 'invalid' })
      }
      if (description.trim().length < 10 || description.length > 50000) {
        throw new ServiceError('validation', { description: 'invalid' })
      }
      if (source.length > 100) {
        throw new ServiceError('validation', { source: 'invalid' })
      }
      if (category && category.length > 100) {
        throw new ServiceError('validation', { category: 'invalid' })
      }
      try {
        const body: Record<string, unknown> = {
          complaint_ref: complaintRef,
          description,
          source,
          category,
        }
        if (input.sourceMetadata && Object.keys(input.sourceMetadata).length > 0) {
          body.source_metadata = input.sourceMetadata
        }
        const raw = await client.post<unknown>('/complaints/', body, { signal })
        const dto = validateBackendComplaintDto(raw)
        return mapBackendComplaintDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiUploadsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiUploadsService {
  const client = createApiClient(config, tokenProvider)
  function validateFile(file: File) {
    const lower = file.name.toLowerCase()
    const allowed = API_UPLOAD_LIMITS.allowedExtensions.some((ext) =>
      lower.endsWith(ext),
    )
    if (!allowed) {
      throw new ServiceError('validation', { file: 'unsupported_type' })
    }
    if (file.size === 0) {
      throw new ServiceError('validation', { file: 'empty' })
    }
    if (file.size > API_UPLOAD_LIMITS.maxFileBytes) {
      throw new ServiceError('validation', { file: 'too_large' })
    }
  }
  return {
    async previewComplaints(
      file: File,
      signal?: AbortSignal,
    ): Promise<ApiUploadPreview> {
      validateFile(file)
      const formData = new FormData()
      formData.append(API_UPLOAD_LIMITS.fieldName, file, file.name)
      try {
        const raw = await client.post<unknown>('/uploads/complaints/preview', formData, {
          signal,
          timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
        })
        const dto = validateBackendUploadPreviewResponseDto(raw)
        return mapBackendUploadPreviewResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async uploadComplaints(
      file: File,
      signal?: AbortSignal,
    ): Promise<ApiUploadResult> {
      validateFile(file)
      const formData = new FormData()
      formData.append(API_UPLOAD_LIMITS.fieldName, file, file.name)
      try {
        const raw = await client.post<unknown>('/uploads/complaints', formData, {
          signal,
          timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
        })
        const dto = validateBackendUploadResponseDto(raw)
        return mapBackendUploadResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiIndicatorsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiIndicatorsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async list({
      skip = 0,
      limit = 50,
      indicatorType,
      complaintId,
      signal,
    } = {}): Promise<ApiIndicatorPage> {
      const safeSkip = Math.max(0, Math.floor(skip))
      const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)))
      if (complaintId !== undefined && (!Number.isInteger(complaintId) || complaintId < 1)) {
        throw new ServiceError('validation', { complaint_id: 'invalid' })
      }
      try {
        const raw = await client.get<unknown>('/indicators/', {
          query: {
            skip: safeSkip,
            limit: safeLimit,
            indicator_type: indicatorType || undefined,
            complaint_id: complaintId,
          },
          signal,
        })
        const dto = validateBackendIndicatorListDto(raw)
        return mapBackendIndicatorListDto(dto, safeSkip, safeLimit)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async extract(
      complaintId: number,
      signal?: AbortSignal,
    ): Promise<ApiExtractionResult> {
      if (!Number.isInteger(complaintId) || complaintId < 1) {
        throw new ServiceError('validation', { complaint_id: 'invalid' })
      }
      try {
        const raw = await client.post<unknown>(
          `/indicators/extract/${complaintId}`,
          undefined,
          {
            signal,
            timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
          },
        )
        const dto = validateBackendExtractionResponseDto(raw)
        return mapBackendExtractionResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiCorrelationService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiCorrelationService {
  const client = createApiClient(config, tokenProvider)
  return {
    async extractPending(
      limit = 100,
      signal?: AbortSignal,
    ): Promise<ApiBulkExtractionResult> {
      const safeLimit = Math.min(500, Math.max(1, Math.floor(limit)))
      try {
        const raw = await client.post<unknown>(
          '/correlation/extract-pending',
          undefined,
          {
            query: { limit: safeLimit },
            signal,
            timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
          },
        )
        const dto = validateBackendBulkExtractionResponseDto(raw)
        return mapBackendBulkExtractionResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async sharedIndicators({
      minComplaints = 2,
      indicatorType,
      signal,
    } = {}): Promise<ApiCorrelationResult> {
      const safeMin = Math.max(2, Math.floor(minComplaints))
      try {
        const raw = await client.get<unknown>('/correlation/shared-indicators', {
          query: {
            min_complaints: safeMin,
            indicator_type: indicatorType || undefined,
          },
          signal,
        })
        const dto = validateBackendCorrelationResponseDto(raw)
        return mapBackendCorrelationResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async clusters({ minComplaints = 2, signal } = {}): Promise<ApiClusterResult> {
      const safeMin = Math.max(2, Math.floor(minComplaints))
      try {
        const raw = await client.get<unknown>('/correlation/clusters', {
          query: { min_complaints: safeMin },
          signal,
        })
        const dto = validateBackendClusterResponseDto(raw)
        return mapBackendClusterResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async graph({
      minComplaints = 2,
      limit = 100,
      signal,
    } = {}): Promise<ApiGraphSnapshot> {
      const safeMin = Math.max(2, Math.floor(minComplaints))
      const safeLimit = Math.min(500, Math.max(1, Math.floor(limit)))
      try {
        const raw = await client.get<unknown>('/correlation/graph', {
          query: { min_complaints: safeMin, limit: safeLimit },
          signal,
        })
        const dto = validateBackendGraphResponseDto(raw)
        return mapBackendGraphResponseDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiInvestigationsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiInvestigationsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async list({
      status,
      reviewQueue,
      order = 'desc',
      complaintId,
      skip = 0,
      limit = 25,
      signal,
    } = {}): Promise<ApiInvestigationPage> {
      const safeSkip = Math.max(0, Math.floor(skip))
      const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)))
      try {
        const raw = await client.get<unknown>('/dashboard/investigations', {
          query: {
            status: status || undefined,
            review_queue: reviewQueue ? true : undefined,
            order,
            complaint_id: complaintId,
            skip: safeSkip,
            limit: safeLimit,
          },
          signal,
        })
        const dto = validateBackendInvestigationPageDto(raw)
        return mapBackendInvestigationPageDto(dto, safeSkip, safeLimit)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async create(
      input: ApiStartInvestigationInput,
      signal?: AbortSignal,
    ): Promise<ApiInvestigation> {
      if (!Number.isInteger(input.complaintId) || input.complaintId < 1) {
        throw new ServiceError('validation', { complaint_id: 'invalid' })
      }
      const payload: { complaint_id: number; request_key?: string } = {
        complaint_id: input.complaintId,
      }
      if (input.requestKey && input.requestKey.trim().length >= 8) {
        payload.request_key = input.requestKey.trim()
      }
      try {
        const raw = await client.post<unknown>('/investigations', payload, {
          signal,
          timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
        })
        const dto = validateBackendInvestigationStatusDto(raw)
        return mapBackendInvestigationStatusDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async get(uid: string, signal?: AbortSignal): Promise<ApiInvestigation> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}`,
          { signal },
        )
        const dto = validateBackendInvestigationStatusDto(raw)
        return mapBackendInvestigationStatusDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async cancel(uid: string, signal?: AbortSignal): Promise<ApiInvestigation> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.post<unknown>(
          `/investigations/${encodeURIComponent(clean)}/cancel`,
          undefined,
          { signal },
        )
        const dto = validateBackendInvestigationStatusDto(raw)
        return mapBackendInvestigationStatusDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiAgentsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiAgentsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async list(uid: string, signal?: AbortSignal): Promise<ApiAgentExecution[]> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}/agents`,
          { signal },
        )
        const dto = validateBackendAgentExecutionListDto(raw)
        return dto.map(mapBackendAgentExecutionDto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiInvestigationResultsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiInvestigationResultsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async get(
      uid: string,
      signal?: AbortSignal,
    ): Promise<ApiInvestigationResultsSummary> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}/results`,
          { signal },
        )
        const dto = validateBackendInvestigationResultsDto(raw)
        return mapBackendInvestigationResultsDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async getSpecialists(
      uid: string,
      signal?: AbortSignal,
    ): Promise<ApiSpecialistBundle> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}/results`,
          { signal },
        )
        const dto = validateBackendInvestigationResultsDto(raw)
        return mapSpecialistBundleFromResults(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiRiskService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiRiskService {
  const client = createApiClient(config, tokenProvider)
  return {
    async history(
      complaintId: number,
      signal?: AbortSignal,
    ): Promise<ApiRiskHistoryEntry[]> {
      if (!Number.isInteger(complaintId) || complaintId < 1) {
        throw new ServiceError('validation', { complaint_id: 'invalid' })
      }
      try {
        const raw = await client.get<unknown>(
          `/complaints/${complaintId}/risk-history`,
          { signal },
        )
        const dto = validateBackendRiskHistoryDto(raw)
        return mapBackendRiskHistoryDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiEvidenceService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiEvidenceService {
  const client = createApiClient(config, tokenProvider)
  return {
    async upload(uid, kind, source, file, signal) {
      if (!uid.trim() || !EVIDENCE_UPLOAD_KINDS.includes(kind) || !source.trim()
          || [...source].length > 250 || file.size < 1 || file.size > EVIDENCE_UPLOAD_LIMIT) {
        throw new ServiceError('validation')
      }
      const epoch = tokenProvider.getEpoch?.()
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const chunks: string[] = []
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)))
        }
        if (signal?.aborted || tokenProvider.getEpoch?.() !== epoch) {
          throw new ServiceError('cancelled')
        }
        const raw = await administrationResponse(tokenProvider, () => client.post<unknown>(
          `/investigations/${encodeURIComponent(uid.trim())}/evidence`,
          { kind, source, content_base64: btoa(chunks.join('')) },
          { signal, timeoutMs: LONG_MUTATION_TIMEOUT_MS },
        ))
        const dto = validateBackendEvidenceMetadataDto(raw)
        if (dto.case_id !== uid.trim() || dto.kind !== kind || dto.source !== source || dto.size !== file.size) {
          throw new ApiError('invalid_response', 502, 'internal', 'Unexpected uploaded artifact metadata.')
        }
        return mapBackendEvidenceMetadataDto(dto)
      } catch (cause) {
        if (cause instanceof ServiceError) throw cause
        throw toServiceError(cause)
      }
    },
    async list(uid: string, signal?: AbortSignal): Promise<ApiEvidenceMetadata[]> {
      const clean = uid.trim()
      if (!clean) throw new ServiceError('validation', { uid: 'invalid' })
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}/evidence`,
          { signal },
        )
        const dto = validateBackendEvidenceListDto(raw)
        return dto.map(mapBackendEvidenceMetadataDto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async verify(
      evidenceId: string,
      signal?: AbortSignal,
    ): Promise<ApiEvidenceVerifyResult> {
      const clean = evidenceId.trim()
      if (!/^[0-9a-f]{32}$/i.test(clean)) {
        throw new ServiceError('not_found')
      }
      try {
        const raw = await client.get<unknown>(
          `/evidence/${encodeURIComponent(clean)}/verify`,
          { signal },
        )
        const dto = validateBackendEvidenceVerifyDto(raw)
        return mapBackendEvidenceVerifyDto(clean, dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async download(evidenceId: string, signal?: AbortSignal): Promise<Blob> {
      const clean = evidenceId.trim()
      if (!/^[0-9a-f]{32}$/i.test(clean)) {
        throw new ServiceError('not_found')
      }
      try {
        return await client.get<Blob>(
          `/evidence/${encodeURIComponent(clean)}/download`,
          { responseFormat: 'blob', signal },
        )
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiReviewsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiReviewsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async decide(
      uid: string,
      input: ApiReviewDecisionInput,
      signal?: AbortSignal,
    ): Promise<ApiReviewVerdict> {
      const clean = uid.trim()
      if (!clean) {
        throw new ServiceError('validation', { uid: 'invalid' })
      }
      const payload = buildBackendReviewDecisionRequest(input)
      if (!payload) {
        throw new ServiceError('validation', { review: 'invalid' })
      }
      try {
        const raw = await client.post<unknown>(
          `/investigations/${encodeURIComponent(clean)}/review`,
          payload,
          { signal },
        )
        const dto = validateBackendReviewVerdictDto(raw)
        return mapBackendReviewVerdictDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

export function createApiReportsService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
): ApiReportsService {
  const client = createApiClient(config, tokenProvider)
  return {
    async getJson(uid: string, signal?: AbortSignal): Promise<ApiReportExport> {
      const clean = uid.trim()
      if (!clean) {
        throw new ServiceError('validation', { uid: 'invalid' })
      }
      try {
        const raw = await client.get<unknown>(
          `/investigations/${encodeURIComponent(clean)}/report`,
          { signal },
        )
        const dto = validateBackendReportExportDto(raw)
        return mapBackendReportExportDto(dto)
      } catch (cause) {
        throw toServiceError(cause)
      }
    },

    async downloadPdf(uid: string, signal?: AbortSignal): Promise<Blob> {
      const clean = uid.trim()
      if (!clean) {
        throw new ServiceError('validation', { uid: 'invalid' })
      }
      try {
        const blob = await client.get<Blob>(
          `/investigations/${encodeURIComponent(clean)}/report.pdf`,
          {
            responseFormat: 'blob',
            headers: { Accept: 'application/pdf' },
            signal,
            timeoutMs: Math.max(config.requestTimeoutMs, LONG_MUTATION_TIMEOUT_MS),
          },
        )
        if (blob.type && !blob.type.toLowerCase().includes('application/pdf')) {
          throw new ApiError(
            'unsupported_content_type',
            502,
            'internal',
            'Report download did not return application/pdf.',
          )
        }
        const headerBytes = new Uint8Array(await blob.slice(0, 5).arrayBuffer())
        if (!isPdfMagicHeader(headerBytes)) {
          throw new ApiError(
            'invalid_response',
            502,
            'internal',
            'Report PDF download failed %PDF- signature validation.',
          )
        }
        return blob
      } catch (cause) {
        throw toServiceError(cause)
      }
    },
  }
}

/**
 * Real API adapter foundation for Phase 5.6.
 * Health, authentication, complaints, bulk uploads, indicators, correlation,
 * investigations, agents, specialist results, risk history, evidence
 * metadata/verify/download, officer review decisions, and report exports
 * (JSON + PDF) are integrated against real FastAPI.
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
