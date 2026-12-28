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
  { id: 'health', status: 'integrated', backendPath: 'GET /api/v1/health', plannedPhase: '5.1' },
  { id: 'authentication', status: 'integrated', backendPath: 'POST /api/v1/auth/login, /logout', plannedPhase: '5.2' },
  { id: 'officers', status: 'integrated', backendPath: 'POST /api/v1/auth/officers', plannedPhase: '5.7' },
  { id: 'officerManagement', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Proposal' },
  { id: 'auditDetailExport', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Proposal' },
  { id: 'systemStatus', status: 'integrated', backendPath: 'GET /api/v1/health (reused)', plannedPhase: '5.7' },
  { id: 'complaints', status: 'integrated', backendPath: 'GET/POST /api/v1/complaints/, GET /{id}', plannedPhase: '5.3' },
  { id: 'bulkImport', status: 'integrated', backendPath: 'POST /api/v1/uploads/complaints', plannedPhase: '5.3' },
  { id: 'indicators', status: 'integrated', backendPath: 'GET /api/v1/indicators/, POST /extract/{id}', plannedPhase: '5.3' },
  { id: 'correlation', status: 'integrated', backendPath: 'GET /api/v1/correlation/*, POST /extract-pending', plannedPhase: '5.3' },
  { id: 'investigations', status: 'integrated', backendPath: 'POST /api/v1/investigations, GET /{uid}, /{uid}/results, /{uid}/cancel, /dashboard/investigations', plannedPhase: '5.4' },
  { id: 'agents', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/agents', plannedPhase: '5.4' },
  { id: 'specialists', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/results (reused)', plannedPhase: '5.5' },
  { id: 'risk', status: 'integrated', backendPath: 'GET /api/v1/complaints/{cid}/risk-history', plannedPhase: '5.5' },
  { id: 'evidenceUpload', status: 'integrated', backendPath: 'POST /investigations/{uid}/evidence', plannedPhase: '5.8' },
  { id: 'evidence', status: 'integrated', backendPath: 'GET /investigations/{uid}/evidence, /evidence/{eid}/{verify,download}', plannedPhase: '5.5' },
  { id: 'reviews', status: 'integrated', backendPath: 'POST /api/v1/investigations/{uid}/review', plannedPhase: '5.6' },
  { id: 'reports', status: 'integrated', backendPath: 'GET /api/v1/investigations/{uid}/report(.pdf)', plannedPhase: '5.6' },
  { id: 'audit', status: 'integrated', backendPath: 'GET /api/v1/audit', plannedPhase: '5.7' },
  { id: 'dashboard', status: 'integrated', backendPath: 'GET /api/v1/dashboard', plannedPhase: '5.7' },
  { id: 'notifications', status: 'unsupported-by-backend', backendPath: null, plannedPhase: 'Proposal' },
  { id: 'prototypeControls', status: 'mock-only', backendPath: null, plannedPhase: 'Mock only' },
]
