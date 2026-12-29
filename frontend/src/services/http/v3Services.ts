import type { RuntimeConfig } from '../../config/runtime'
import { apiSession } from './apiSession'
import { createApiClient } from './client'
import { ApiError } from './errors'
import type { TokenProvider } from './tokenProvider'
import type {
  BlacklistEntry,
  BlacklistImportItemInput,
  BlacklistImportResult,
  BlacklistLookupResult,
  CollectionJob,
  DomainCollectionResult,
  IndicatorStatusRecord,
  IndicatorStatusUpdateInput,
  InfrastructureRelation,
  LookalikeResponse,
  PagedResult,
  WebsiteCollectionResult,
} from './dto/intelligence'
import type {
  ClassificationRecord,
  DraftNotice,
  DraftNoticeCreateInput,
  MonitorAlert,
  MonitorSnapshot,
  MonitorTarget,
  MonitorTargetCreateInput,
  MonitorTargetPatchInput,
  NoticeTemplate,
  NoticeTemplateCreateInput,
  ScoringConfig,
  ScoringConfigCreateInput,
  TaxonomyCategory,
  VerifyClassificationInput,
  VerifyClassificationResponse,
  WebsiteIntelRecord,
} from './dto/processing'

const COLLECTION_TIMEOUT_MS = 60_000

async function guarded<T>(
  tokenProvider: TokenProvider,
  run: () => Promise<T>,
): Promise<T> {
  const epoch = tokenProvider.getEpoch?.()
  const data = await run()
  if (tokenProvider.getEpoch?.() !== epoch) {
    throw new ApiError('cancelled', 0, 'cancelled', 'The active officer session changed.')
  }
  return data
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function createApiIntelligenceService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
) {
  const client = createApiClient(config, tokenProvider)
  return {
    listBlacklist(
      params: {
        indicatorType?: string
        status?: string
        source?: string
        skip?: number
        limit?: number
      },
      signal?: AbortSignal,
    ): Promise<PagedResult<BlacklistEntry>> {
      return guarded(tokenProvider, () =>
        client.get('/intelligence/blacklist', {
          query: {
            indicator_type: params.indicatorType || undefined,
            status: params.status || undefined,
            source: params.source || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    lookupBlacklist(
      indicatorType: string,
      value: string,
      signal?: AbortSignal,
    ): Promise<BlacklistLookupResult> {
      return guarded(tokenProvider, () =>
        client.get('/intelligence/blacklist/lookup', {
          query: { indicator_type: indicatorType, value },
          signal,
        }),
      )
    },
    importBlacklist(
      entries: BlacklistImportItemInput[],
      signal?: AbortSignal,
    ): Promise<BlacklistImportResult> {
      return guarded(tokenProvider, () =>
        client.post('/intelligence/blacklist/import', { entries }, { signal }),
      )
    },
    listIndicatorStatuses(
      params: {
        indicatorType?: string
        status?: string
        skip?: number
        limit?: number
      },
      signal?: AbortSignal,
    ): Promise<PagedResult<IndicatorStatusRecord>> {
      return guarded(tokenProvider, () =>
        client.get('/intelligence/indicators/status', {
          query: {
            indicator_type: params.indicatorType || undefined,
            status: params.status || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    updateIndicatorStatus(
      input: IndicatorStatusUpdateInput,
      signal?: AbortSignal,
    ): Promise<IndicatorStatusRecord> {
      return guarded(tokenProvider, () =>
        client.put('/intelligence/indicators/status', input, { signal }),
      )
    },
    findLookalikes(
      input: { candidates: string[]; references?: string[]; max_edit_distance?: number },
      signal?: AbortSignal,
    ): Promise<LookalikeResponse> {
      return guarded(tokenProvider, () =>
        client.post('/intelligence/correlation/lookalikes', input, { signal }),
      )
    },
    listInfrastructureRelations(
      params: {
        relationType?: string
        pivotValue?: string
        caseId?: string
        skip?: number
        limit?: number
      },
      signal?: AbortSignal,
    ): Promise<PagedResult<InfrastructureRelation>> {
      return guarded(tokenProvider, () =>
        client.get('/intelligence/infrastructure/relations', {
          query: {
            relation_type: params.relationType || undefined,
            pivot_value: params.pivotValue || undefined,
            case_id: params.caseId || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
  }
}

export function createApiCollectionService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
) {
  const client = createApiClient(config, tokenProvider)
  return {
    collectWebsite(
      input: { url: string; case_id?: string | null; use_cache?: boolean },
      signal?: AbortSignal,
    ): Promise<WebsiteCollectionResult> {
      return guarded(tokenProvider, () =>
        client.post('/collection/website', input, {
          signal,
          timeoutMs: COLLECTION_TIMEOUT_MS,
        }),
      )
    },
    collectDomain(
      input: { host: string; use_cache?: boolean },
      signal?: AbortSignal,
    ): Promise<DomainCollectionResult> {
      return guarded(tokenProvider, () =>
        client.post('/collection/domain', input, {
          signal,
          timeoutMs: COLLECTION_TIMEOUT_MS,
        }),
      )
    },
    listJobs(
      params: { status?: string; skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<CollectionJob>> {
      return guarded(tokenProvider, () =>
        client.get('/collection/jobs', {
          query: {
            status: params.status || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 25,
          },
          signal,
        }),
      )
    },
    getJob(jobId: string, signal?: AbortSignal): Promise<CollectionJob> {
      return guarded(tokenProvider, () =>
        client.get(`/collection/jobs/${encodeURIComponent(jobId)}`, { signal }),
      )
    },
    cancelJob(jobId: string, signal?: AbortSignal): Promise<CollectionJob> {
      return guarded(tokenProvider, () =>
        client.post(`/collection/jobs/${encodeURIComponent(jobId)}/cancel`, undefined, { signal }),
      )
    },
  }
}

export function createApiProcessingService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
) {
  const client = createApiClient(config, tokenProvider)
  let templatesInFlight: { epoch: number | undefined; promise: Promise<NoticeTemplate[]> } | null = null
  return {
    listScoringConfigs(
      scope?: 'payment' | 'website',
      signal?: AbortSignal,
    ): Promise<ScoringConfig[]> {
      return guarded(tokenProvider, () =>
        client.get('/processing/scoring-configs', {
          query: scope ? { scope } : undefined,
          signal,
        }),
      )
    },
    createScoringConfig(
      input: ScoringConfigCreateInput,
      signal?: AbortSignal,
    ): Promise<ScoringConfig> {
      return guarded(tokenProvider, () =>
        client.post('/processing/scoring-configs', input, { signal }),
      )
    },
    listTaxonomy(signal?: AbortSignal): Promise<TaxonomyCategory[]> {
      return guarded(tokenProvider, () =>
        client.get('/processing/taxonomy', { signal }),
      )
    },
    addTaxonomyCategory(
      input: { code: string; label: string; website_type?: string | null },
      signal?: AbortSignal,
    ): Promise<{ registered: string; count: number }> {
      return guarded(tokenProvider, () =>
        client.post('/processing/taxonomy', input, { signal }),
      )
    },
    listClassifications(
      params: { verificationStatus?: string; skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<ClassificationRecord>> {
      return guarded(tokenProvider, () =>
        client.get('/processing/classifications', {
          query: {
            verification_status: params.verificationStatus || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    getClassification(cid: string, signal?: AbortSignal): Promise<ClassificationRecord> {
      return guarded(tokenProvider, () =>
        client.get(`/processing/classifications/${encodeURIComponent(cid)}`, { signal }),
      )
    },
    verifyClassification(
      cid: string,
      input: VerifyClassificationInput,
      signal?: AbortSignal,
    ): Promise<VerifyClassificationResponse> {
      return guarded(tokenProvider, () =>
        client.post(`/processing/classifications/${encodeURIComponent(cid)}/verify`, input, {
          signal,
        }),
      )
    },
    listWebsiteIntel(
      params: {
        complaintId?: number
        domain?: string
        riskLevel?: string
        verificationStatus?: string
        blacklistStatus?: string
        skip?: number
        limit?: number
      },
      signal?: AbortSignal,
    ): Promise<PagedResult<WebsiteIntelRecord>> {
      return guarded(tokenProvider, () =>
        client.get('/processing/website-intel', {
          query: {
            complaint_id: params.complaintId || undefined,
            domain: params.domain || undefined,
            risk_level: params.riskLevel || undefined,
            verification_status: params.verificationStatus || undefined,
            blacklist_status: params.blacklistStatus || undefined,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    getWebsiteIntel(wid: string, signal?: AbortSignal): Promise<WebsiteIntelRecord> {
      return guarded(tokenProvider, () =>
        client.get(`/processing/website-intel/${encodeURIComponent(wid)}`, { signal }),
      )
    },
    exportWebsiteIntel(
      params: {
        format: 'csv' | 'xlsx' | 'json'
        riskLevel?: string
        verificationStatus?: string
      },
      signal?: AbortSignal,
    ): Promise<Blob> {
      return guarded(tokenProvider, () =>
        client.get('/processing/website-intel/export', {
          query: {
            format: params.format,
            risk_level: params.riskLevel || undefined,
            verification_status: params.verificationStatus || undefined,
          },
          responseFormat: 'blob',
          signal,
        }),
      )
    },
    listNoticeTemplates(_signal?: AbortSignal): Promise<NoticeTemplate[]> {
      void _signal
      const epoch = tokenProvider.getEpoch?.()
      if (templatesInFlight && templatesInFlight.epoch === epoch) {
        return templatesInFlight.promise
      }
      const promise = guarded(tokenProvider, () =>
        client.get<NoticeTemplate[]>('/processing/notice-templates'),
      ).finally(() => {
        if (templatesInFlight?.promise === promise) templatesInFlight = null
      })
      templatesInFlight = { epoch, promise }
      return promise
    },
    createNoticeTemplate(
      input: NoticeTemplateCreateInput,
      signal?: AbortSignal,
    ): Promise<{ id: string; code: string; name: string }> {
      return guarded(tokenProvider, () =>
        client.post('/processing/notice-templates', input, { signal }),
      )
    },
    listNotices(
      params: { skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<DraftNotice>> {
      return guarded(tokenProvider, () =>
        client.get('/processing/notices', {
          query: { skip: params.skip ?? 0, limit: params.limit ?? 50 },
          signal,
        }),
      )
    },
    createDraftNotice(
      input: DraftNoticeCreateInput,
      signal?: AbortSignal,
    ): Promise<DraftNotice> {
      return guarded(tokenProvider, () =>
        client.post('/processing/notices/draft', input, { signal }),
      )
    },
    downloadNoticeDocx(nid: string, signal?: AbortSignal): Promise<Blob> {
      return guarded(tokenProvider, () =>
        client.get(`/processing/notices/${encodeURIComponent(nid)}/docx`, {
          responseFormat: 'blob',
          signal,
        }),
      )
    },
    downloadNoticePdf(nid: string, signal?: AbortSignal): Promise<Blob> {
      return guarded(tokenProvider, () =>
        client.get(`/processing/notices/${encodeURIComponent(nid)}/pdf`, {
          responseFormat: 'blob',
          signal,
        }),
      )
    },
  }
}

export function createApiMonitoringService(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = apiSession,
) {
  const client = createApiClient(config, tokenProvider)
  return {
    listTargets(
      params: { enabled?: boolean; skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<MonitorTarget>> {
      return guarded(tokenProvider, () =>
        client.get('/monitoring/targets', {
          query: {
            enabled: params.enabled,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    createTarget(
      input: MonitorTargetCreateInput,
      signal?: AbortSignal,
    ): Promise<MonitorTarget> {
      return guarded(tokenProvider, () =>
        client.post('/monitoring/targets', input, { signal }),
      )
    },
    updateTarget(
      tid: string,
      input: MonitorTargetPatchInput,
      signal?: AbortSignal,
    ): Promise<MonitorTarget> {
      return guarded(tokenProvider, () =>
        client.patch(`/monitoring/targets/${encodeURIComponent(tid)}`, input, { signal }),
      )
    },
    runTarget(tid: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
      return guarded(tokenProvider, () =>
        client.post(`/monitoring/targets/${encodeURIComponent(tid)}/run`, undefined, {
          signal,
          timeoutMs: COLLECTION_TIMEOUT_MS,
        }),
      )
    },
    cancelTarget(tid: string, signal?: AbortSignal): Promise<MonitorTarget> {
      return guarded(tokenProvider, () =>
        client.post(`/monitoring/targets/${encodeURIComponent(tid)}/cancel`, undefined, { signal }),
      )
    },
    listSnapshots(
      tid: string,
      params: { skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<MonitorSnapshot>> {
      return guarded(tokenProvider, () =>
        client.get(`/monitoring/targets/${encodeURIComponent(tid)}/snapshots`, {
          query: { skip: params.skip ?? 0, limit: params.limit ?? 50 },
          signal,
        }),
      )
    },
    listAlerts(
      params: { acknowledged?: boolean; skip?: number; limit?: number },
      signal?: AbortSignal,
    ): Promise<PagedResult<MonitorAlert>> {
      return guarded(tokenProvider, () =>
        client.get('/monitoring/alerts', {
          query: {
            acknowledged: params.acknowledged,
            skip: params.skip ?? 0,
            limit: params.limit ?? 50,
          },
          signal,
        }),
      )
    },
    exportAlerts(format: 'csv' | 'xlsx', signal?: AbortSignal): Promise<Blob> {
      return guarded(tokenProvider, () =>
        client.get('/monitoring/alerts/export', {
          query: { format },
          responseFormat: 'blob',
          signal,
        }),
      )
    },
  }
}
