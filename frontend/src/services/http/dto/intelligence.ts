export const BLACKLIST_STATUSES = [
  'Confirmed Blacklisted',
  'Reported',
  'Suspected',
  'Not Found',
  'Unknown',
] as const
export type BlacklistStatus = (typeof BLACKLIST_STATUSES)[number]

export const BLACKLIST_RELIABILITIES = [
  'high',
  'medium',
  'low',
  'unverified',
] as const
export type BlacklistReliability = (typeof BLACKLIST_RELIABILITIES)[number]

export const INDICATOR_INTEL_STATUSES = [
  'New',
  'Previously Reported',
  'Blacklisted',
  'Under Monitoring',
  'Previously Actioned',
  'Whitelisted',
  'Benign',
] as const
export type IndicatorIntelStatus = (typeof INDICATOR_INTEL_STATUSES)[number]

export interface BlacklistEntry {
  readonly id: number
  readonly indicator_type: string
  readonly normalized_value: string
  readonly source: string
  readonly reliability: string
  readonly status: string
  readonly category: string | null
  readonly reason: string | null
  readonly source_timestamp: string | null
  readonly previous_complaints: number
  readonly previous_actions: string[]
  readonly active: boolean
  readonly created_at: string
}

export interface BlacklistImportItemInput {
  indicator_type: string
  value: string
  source: string
  reliability?: BlacklistReliability
  status?: BlacklistStatus
  category?: string | null
  reason?: string | null
  source_timestamp?: string | null
  previous_complaints?: number
  previous_actions?: string[]
  active?: boolean
}

export interface BlacklistImportResult {
  readonly imported: number
  readonly updated: number
  readonly invalid: number
  readonly errors: Array<{ index?: number; reason?: string; [k: string]: unknown }>
}

export interface BlacklistLookupResult {
  readonly indicator_type: string
  readonly value: string
  readonly status: string
  readonly local_source_checked: boolean
  readonly external_source_status: string
  readonly matches: BlacklistEntry[]
  readonly note: string
}

export interface IndicatorStatusRecord {
  readonly id: number
  readonly indicator_type: string
  readonly normalized_value: string
  readonly status: string
  readonly notes: string | null
  readonly source: string
  readonly previous_complaints: number
  readonly previous_actions: string[]
  readonly updated_by: string | null
  readonly created_at: string
  readonly updated_at: string
}

export interface IndicatorStatusUpdateInput {
  indicator_type: string
  value: string
  status: IndicatorIntelStatus
  notes?: string | null
  source?: string
  previous_complaints?: number | null
  previous_actions?: string[] | null
}

export interface LookalikeLead {
  readonly candidate: string
  readonly reference: string
  readonly edit_distance: number
  readonly match_types?: string[]
  readonly similarity?: number
  readonly is_proof_of_fraud?: boolean
  readonly note?: string
  readonly [k: string]: unknown
}

export interface LookalikeResponse {
  readonly total_leads: number
  readonly reference_count: number
  readonly items: LookalikeLead[]
}

export interface InfrastructureRelation {
  readonly id: number
  readonly case_id: string | null
  readonly relation_type: string
  readonly pivot_value: string
  readonly source_entity: string
  readonly target_entity: string
  readonly provenance: Record<string, unknown>
  readonly source: string
  readonly note: string
  readonly observed_at: string
}

export interface PagedResult<T> {
  readonly total: number
  readonly items: T[]
}

export interface CollectionJob {
  readonly id: string
  readonly kind: string
  readonly target: string
  readonly case_id: string | null
  readonly status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | string
  readonly result: Record<string, unknown>
  readonly error: string | null
  readonly created_by: string | null
  readonly created_at: string
  readonly updated_at: string
}

export interface WebsiteCollectionResult {
  readonly job_id: string
  readonly status: string
  readonly original_url?: string
  readonly final_url?: string | null
  readonly http_status?: number | null
  readonly redirect_chain?: string[]
  readonly captured_at?: string | null
  readonly title?: string | null
  readonly visible_text?: string | null
  readonly screenshot_base64?: string | null
  readonly screenshot_sha256?: string | null
  readonly screenshot_status?: string | null
  readonly failure_reason?: string | null
  readonly flags?: string[]
  readonly forms?: number
  readonly payment_analysis?: Record<string, unknown>
  readonly preserved_evidence_ids?: string[]
  readonly website_intel_id?: string | null
  readonly source?: string
  readonly [k: string]: unknown
}

export interface DomainCollectionResult {
  readonly host?: string
  readonly status?: string
  readonly failure_reason?: string | null
  readonly rdap?: Record<string, unknown> | null
  readonly dns?: Record<string, unknown> | null
  readonly tls?: Record<string, unknown> | null
  readonly hosting?: Record<string, unknown> | null
  readonly historical_dns?: unknown[] | null
  readonly source?: string
  readonly timestamp?: string | null
  readonly availability?: Record<string, string> | null
  readonly [k: string]: unknown
}
