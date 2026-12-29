import type { Services } from './contracts/service'
import { runtimeConfig, type DataMode } from '../config/runtime'
import { mockServices } from './mock/adapter'
import { getRevision as mockGetRevision, subscribe as mockSubscribe } from './mock/database'
import {
  createApiAgentsService,
  createApiAuditService,
  createApiDashboardService,
  createApiOfficersService,
  createApiAuthService,
  createApiComplaintsService,
  createApiCorrelationService,
  createApiEvidenceService,
  createApiHealthService,
  createApiIndicatorsService,
  createApiInvestigationResultsService,
  createApiInvestigationsService,
  createApiReportsService,
  createApiReviewsService,
  createApiRiskService,
  createApiServices,
  createApiUploadsService,
} from './http/adapter'
import {
  createApiCollectionService,
  createApiIntelligenceService,
  createApiMonitoringService,
  createApiProcessingService,
} from './http/v3Services'
import { apiSession } from './http/apiSession'

export const dataSource: DataMode = runtimeConfig.dataMode

export const services: Services =
  dataSource === 'api'
    ? createApiServices(runtimeConfig, apiSession)
    : mockServices

export const apiHealth = createApiHealthService(runtimeConfig, apiSession)
export const apiAuth = createApiAuthService(runtimeConfig, apiSession)
export const apiComplaints = createApiComplaintsService(runtimeConfig, apiSession)
export const apiUploads = createApiUploadsService(runtimeConfig, apiSession)
export const apiIndicators = createApiIndicatorsService(runtimeConfig, apiSession)
export const apiCorrelation = createApiCorrelationService(runtimeConfig, apiSession)
export const apiInvestigations = createApiInvestigationsService(runtimeConfig, apiSession)
export const apiAgents = createApiAgentsService(runtimeConfig, apiSession)
export const apiInvestigationResults = createApiInvestigationResultsService(runtimeConfig, apiSession)
export const apiRisk = createApiRiskService(runtimeConfig, apiSession)
export const apiEvidence = createApiEvidenceService(runtimeConfig, apiSession)
export const apiReviews = createApiReviewsService(runtimeConfig, apiSession)
export const apiReports = createApiReportsService(runtimeConfig, apiSession)
export const apiAudit = createApiAuditService(runtimeConfig, apiSession)
export const apiDashboard = createApiDashboardService(runtimeConfig, apiSession)
export const apiOfficers = createApiOfficersService(runtimeConfig, apiSession)
export const apiIntelligence = createApiIntelligenceService(runtimeConfig, apiSession)
export const apiCollection = createApiCollectionService(runtimeConfig, apiSession)
export const apiProcessing = createApiProcessingService(runtimeConfig, apiSession)
export const apiMonitoring = createApiMonitoringService(runtimeConfig, apiSession)

export const getRevision = () => (dataSource === 'api' ? 0 : mockGetRevision())

export const subscribe = (listener: () => void) =>
  dataSource === 'api' ? () => undefined : mockSubscribe(listener)

export { runtimeConfig } from '../config/runtime'
export { API_CAPABILITIES } from './http/capabilities'
export { apiSession } from './http/apiSession'
