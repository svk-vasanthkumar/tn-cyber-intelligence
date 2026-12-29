export const VERIFICATION_DECISIONS = [
  'accepted',
  'rejected',
  'modified',
  'further_examination',
  'benign_false_positive',
] as const
export type VerificationDecision = (typeof VERIFICATION_DECISIONS)[number]

export type RedFlagVerdict = 'confirmed' | 'rejected' | 'uncertain'

export interface ScoringConfig {
  readonly id: number
  readonly version_tag: string
  readonly scope: 'payment' | 'website' | string
  readonly weights: Record<string, number>
  readonly thresholds: number[]
  readonly active: boolean
  readonly notes: string | null
  readonly created_by: string | null
  readonly created_at: string
}

export interface ScoringConfigCreateInput {
  version_tag: string
  scope: 'payment' | 'website'
  weights: Record<string, number>
  thresholds: [number, number, number]
  activate: boolean
  notes?: string | null
}

export interface TaxonomyCategory {
  readonly code: string
  readonly label: string
  readonly website_type: string
}

export interface ReviewActionRecord {
  readonly id: number
  readonly actor: string
  readonly decision: string
  readonly selected_category: string | null
  readonly remarks: string
  readonly evidence_refs: string[]
  readonly red_flag_verdicts: Record<string, string>
  readonly enforcement_approved: boolean
  readonly created_at: string
}

export interface ClassificationRecord {
  readonly id: string
  readonly case_id: string | null
  readonly website_intel_id: string | null
  readonly target_url_or_handle: string
  readonly ai_category: string
  readonly ai_subcategories: string[]
  readonly ai_confidence: number | null
  readonly ai_confidence_source: string
  readonly ai_mode: string
  readonly ai_rationale: string
  readonly final_category: string
  readonly final_website_type: string
  readonly verification_status: string
  readonly is_verified: boolean
  readonly created_by: string | null
  readonly created_at: string
  readonly updated_at: string
  readonly review_history?: ReviewActionRecord[]
}

export interface VerifyClassificationInput {
  decision: VerificationDecision
  selected_category?: string | null
  remarks: string
  evidence_refs?: string[]
  red_flag_verdicts?: Record<string, RedFlagVerdict>
  approve_enforcement_recommendation?: boolean
}

export interface VerifyClassificationResponse {
  readonly classification: ClassificationRecord
  readonly enforcement_approved: boolean
  readonly action_id: number
}

export interface WebsiteIntelRecord {
  readonly id: string
  readonly complaint_id: number
  readonly case_id: string | null
  readonly original_url: string
  readonly final_url: string | null
  readonly domain: string
  readonly website_type: string
  readonly fraud_type: string
  readonly blacklist_status: string
  readonly blacklist_source: string | null
  readonly domain_age_days: number | null
  readonly hosting: string | null
  readonly ip_addresses: string[]
  readonly payment_mode: string[]
  readonly gateway_domains: string[]
  readonly anonymous_transfer: boolean
  readonly suspicious_payment: boolean
  readonly payment_red_flags: string[]
  readonly website_red_flags: string[]
  readonly payment_risk_pct: number
  readonly weighted_risk_score: number
  readonly red_flag_count: number
  readonly applicable_criteria: number
  readonly red_flag_pct: number
  readonly risk_level: string
  readonly scoring_config_version: string | null
  readonly ai_confidence: number | null
  readonly evidence_available: boolean
  readonly evidence_ids: string[]
  readonly verification_status: string
  readonly reviewer_remarks: string | null
  readonly recommended_action: string
  readonly evidence_captured_at: string | null
  readonly created_at: string
  readonly updated_at: string
}

export interface NoticeTemplate {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly category: string
  readonly legal_disclaimer: string
}

export interface NoticeTemplateCreateInput {
  code: string
  name: string
  category?: string
  subject_template: string
  body_template: string
  legal_disclaimer?: string
}

export interface DraftNotice {
  readonly id: string
  readonly draft_ref: string
  readonly classification_id: string
  readonly website_intel_id: string | null
  readonly template_code: string
  readonly target_url_or_handle: string
  readonly approved_category: string
  readonly evidence_refs: string[]
  readonly reviewer_remarks: string
  readonly rendered_text: string
  readonly status: string
  readonly created_by: string | null
  readonly created_at: string
}

export interface DraftNoticeCreateInput {
  classification_id: string
  template_code: string
  reviewer_remarks?: string | null
  evidence_refs?: string[]
}

export interface MonitorTarget {
  readonly id: string
  readonly target: string
  readonly target_type: 'url' | 'domain' | string
  readonly interval_seconds: number
  readonly enabled: boolean
  readonly running: boolean
  readonly last_status: string
  readonly last_run_at: string | null
  readonly next_run_at: string | null
  readonly created_at: string
}

export interface MonitorTargetCreateInput {
  target: string
  target_type: 'url' | 'domain'
  interval_seconds: number
  enabled: boolean
}

export interface MonitorTargetPatchInput {
  interval_seconds?: number
  enabled?: boolean
}

export interface MonitorSnapshot {
  readonly id: number
  readonly status: string
  readonly snapshot: Record<string, unknown>
  readonly changes: Record<string, unknown> | Array<Record<string, unknown>>
  readonly captured_at: string
}

export interface MonitorAlert {
  readonly id: number
  readonly target_id: string
  readonly snapshot_id: number | null
  readonly change_type: string
  readonly severity: string
  readonly summary: string
  readonly details: Record<string, unknown>
  readonly acknowledged: boolean
  readonly created_at: string
}
