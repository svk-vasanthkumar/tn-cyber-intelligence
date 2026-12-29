export type IntegrationStatus =
  | 'integrated'
  | 'pending'
  | 'unsupported-by-backend'
  | 'mock-only'

export interface ApiCapabilityEntry {
  readonly id: string
  readonly status: IntegrationStatus
  readonly backendPath: string | null
  readonly plannedPhase: string
}

/**
 * Authoritative integration status registry.
 */
export const API_CAPABILITIES: readonly ApiCapabilityEntry[] = [
  { id: 'health', status: 'integrated', backendPath: 'GET /api/v1/health', plannedPhase: 'Available' },
  { id: 'authentication', status: 'integrated', backendPath: 'POST /api/v1/auth/login, /logout', plannedPhase: 'Available' },
  { id: 'officers', status: 'integrated', backendPath: 'POST /api/v1/auth/officers', plannedPhase: 'Available' },
  { id: 'officerManagement', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Unavailable' },
  { id: 'auditDetailExport', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Unavailable' },
  { id: 'systemStatus', status: 'integrated', backendPath: 'GET /api/v1/health, /dashboard', plannedPhase: 'Available' },
  { id: 'complaints', status: 'integrated', backendPath: 'GET/POST /api/v1/complaints/, GET /{id}', plannedPhase: 'Available' },
  { id: 'bulkImport', status: 'integrated', backendPath: 'POST /api/v1/uploads/complaints', plannedPhase: 'Available' },
  { id: 'indicators', status: 'integrated', backendPath: 'GET /api/v1/indicators/, POST /extract/{id}', plannedPhase: 'Available' },
  { id: 'correlation', status: 'integrated', backendPath: 'GET /api/v1/correlation/*, POST /extract-pending', plannedPhase: 'Available' },
  { id: 'investigations', status: 'integrated', backendPath: 'POST /api/v1/investigations, GET /{uid}, /{uid}/results, /{uid}/cancel, /dashboard/investigations', plannedPhase: 'Available' },
  { id: 'agents', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/agents', plannedPhase: 'Available' },
  { id: 'specialists', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/results', plannedPhase: 'Available' },
  { id: 'risk', status: 'integrated', backendPath: 'GET /api/v1/complaints/{cid}/risk-history', plannedPhase: 'Available' },
  { id: 'evidence', status: 'integrated', backendPath: 'GET/POST /investigations/{uid}/evidence, GET /evidence/{eid}/{verify,download}', plannedPhase: 'Available' },
  { id: 'reviews', status: 'integrated', backendPath: 'POST /api/v1/investigations/{uid}/review', plannedPhase: 'Available' },
  { id: 'reports', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/report(.pdf)', plannedPhase: 'Available' },
  { id: 'audit', status: 'integrated', backendPath: 'GET /api/v1/audit', plannedPhase: 'Available' },
  { id: 'dashboard', status: 'integrated', backendPath: 'GET /api/v1/dashboard', plannedPhase: 'Available' },
  { id: 'intelligenceRepository', status: 'integrated', backendPath: '/api/v1/intelligence/*', plannedPhase: 'Available' },
  { id: 'controlledCollection', status: 'integrated', backendPath: '/api/v1/collection/*', plannedPhase: 'Available' },
  { id: 'websiteIntel', status: 'integrated', backendPath: '/api/v1/processing/website-intel*', plannedPhase: 'Available' },
  { id: 'riskConfig', status: 'integrated', backendPath: '/api/v1/processing/scoring-configs, /taxonomy', plannedPhase: 'Available' },
  { id: 'classificationReview', status: 'integrated', backendPath: '/api/v1/processing/classifications*', plannedPhase: 'Available' },
  { id: 'draftNotices', status: 'integrated', backendPath: '/api/v1/processing/notices*, /notice-templates', plannedPhase: 'Available' },
  { id: 'monitoring', status: 'integrated', backendPath: '/api/v1/monitoring/*', plannedPhase: 'Available' },
  { id: 'notifications', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Unavailable' },
  { id: 'prototypeControls', status: 'mock-only', backendPath: null, plannedPhase: 'Simulation only' },
]
