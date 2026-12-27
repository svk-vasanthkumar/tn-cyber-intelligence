export type Id = string
export type IsoDate = string
export type OfficerRole =
  'administrator' | 'investigator' | 'reviewer' | 'analyst'
export type Permission = 'read' | 'investigate' | 'review' | 'administer'
export interface Officer {
  id: Id
  username: string
  name: string
  role: OfficerRole
  active: boolean
}
export interface AuthenticationSession {
  officer: Officer
  issuedAt: IsoDate
  source: 'mock'
}
export const categories = [
  'banking',
  'kyc',
  'investment',
  'jobs',
  'shopping',
  'impersonation',
  'digital-arrest',
  'loan',
  'messaging',
] as const
export type ComplaintCategory = (typeof categories)[number]
export type ComplaintSource = 'manual' | 'import' | 'synthetic'
export type ComplaintStatus = 'pending' | 'extracted'
export interface Complaint {
  id: Id
  reference: string
  description: string
  category: ComplaintCategory | null
  source: ComplaintSource
  status: ComplaintStatus
  district: string
  language: 'en' | 'ta' | 'tanglish'
  createdAt: IsoDate
}
export type IndicatorType =
  | 'url'
  | 'domain'
  | 'ip_address'
  | 'email'
  | 'phone'
  | 'upi'
  | 'ethereum_candidate'
  | 'bitcoin_candidate'
  | 'social_profile'
  | 'messaging_link'
export interface DigitalIndicator {
  id: Id
  type: IndicatorType
  normalized: string
}
export interface IndicatorOccurrence {
  id: Id
  indicatorId: Id
  complaintId: Id
  value: string
  createdAt: IsoDate
}
export interface CorrelationCluster {
  id: Id
  complaintIds: Id[]
  indicatorIds: Id[]
}
export interface CorrelationRelationship {
  sourceId: Id
  targetId: Id
  kind: 'contains_indicator'
}
export type InvestigationStatus =
  'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'
export type InvestigationScope =
  { kind: 'complaint'; complaintId: Id } | { kind: 'cluster'; clusterId: Id }
export interface Investigation {
  id: Id
  scope: InvestigationScope
  status: InvestigationStatus
  investigatorId: Id
  createdAt: IsoDate
  updatedAt: IsoDate
}
export const agentNames = [
  'complaint',
  'indicators',
  'correlation',
  'website',
  'domain',
  'payment',
  'context',
  'risk',
  'evidence',
  'report',
] as const
export type AgentName = (typeof agentNames)[number]
export type AgentStatus =
  'running' | 'completed' | 'failed' | 'timeout' | 'cancelled'
export interface AgentExecution {
  id: Id
  investigationId: Id
  agent: AgentName
  status: AgentStatus
  attempts: number
  startedAt: IsoDate
  elapsedMs: number | null
}
export interface AgentFinding {
  id: Id
  executionId: Id
  evidenceIds: Id[]
  summary: string
  source: 'synthetic'
}
export interface WebsiteIntelligence {
  url: string
  tlsVerified: null
  flags: string[]
}
export interface DomainIntelligence {
  host: string
  addresses: string[]
  nameservers: string[]
}
export interface InfrastructureIntelligence {
  sharedAddress: string
  hosts: string[]
}
export interface PaymentIntelligence {
  handle: string
  accountVerified: null
}
export interface AIContextualAnalysis {
  mode: 'mock' | 'fallback'
  fallbackReason: 'model_unavailable' | 'timeout' | null
  summary: string
}
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical'
export interface RiskFlag {
  findingId: Id
  reason: string
  points: number
}
export interface RiskAssessment {
  id: Id
  investigationId: Id
  score: number
  level: RiskLevel
  flags: RiskFlag[]
  createdAt: IsoDate
}
export interface EvidenceRecord {
  id: Id
  investigationId: Id
  sourceReference: string
  contentReference: Id
  kind: 'synthetic_text' | 'synthetic_html'
  contentType: 'text/plain' | 'text/html'
  bytes: number
  sha256: string
  collectedAt: IsoDate
  integrity: 'unchecked' | 'verified' | 'modified'
}
export interface EvidenceContent {
  id: Id
  text: string
}
export interface EvidenceIntegrityResult {
  evidenceId: Id
  intact: boolean
  computedSha256: string
}
export type ReviewDecision = 'approved' | 'returned'
export interface OfficerReview {
  id: Id
  investigationId: Id
  reviewerId: Id
  decision: ReviewDecision
  comment: string
  createdAt: IsoDate
}
export interface InvestigationReport {
  id: Id
  investigationId: Id
  reviewId: Id | null
  classification: 'preliminary' | 'officer-reviewed'
  summary: string
  createdAt: IsoDate
}
export interface AuditEvent {
  id: Id
  actorId: Id | null
  actorRole: OfficerRole | null
  action: string
  resourceType: string
  resourceId: Id | null
  outcome: 'success' | 'failed' | 'denied'
  description: string
  createdAt: IsoDate
}
export interface Notification {
  id: Id
  label: 'sampleComplaint' | 'sampleCluster' | 'sampleReport'
  resource: { kind: 'complaint' | 'cluster' | 'report'; id: Id }
  read: boolean
  recipientId?: Id
  readBy?: Id[]
  createdAt: IsoDate
}
export interface SystemHealth {
  id: Id
  status: 'available' | 'unavailable'
  simulated: true
}
export const scenarios = [
  'normal',
  'unavailable',
  'validation',
  'denied',
  'missing',
  'duplicate',
  'internal',
  'ai-unavailable',
  'ai-timeout',
] as const
export type Scenario = (typeof scenarios)[number]
export interface MockConfig {
  latencyMs: number
  scenario: Scenario
}
export interface Db {
  officers: Officer[]
  complaints: Complaint[]
  indicators: DigitalIndicator[]
  occurrences: IndicatorOccurrence[]
  clusters: CorrelationCluster[]
  investigations: Investigation[]
  executions: AgentExecution[]
  findings: AgentFinding[]
  risk: RiskAssessment[]
  evidence: EvidenceRecord[]
  contents: EvidenceContent[]
  reviews: OfficerReview[]
  reports: InvestigationReport[]
  audit: AuditEvent[]
  notifications: Notification[]
  system: SystemHealth[]
}
export interface DashboardSummary {
  totalComplaints: number
  totalIndicators: number
  totalInvestigations: number
  pendingReviews: number
  evidenceCount: number
  reportCount: number
  byCategory: Record<string, number>
  byDistrict: Record<string, number>
  byDate: Record<string, number>
  byStatus: Record<string, number>
  byRisk: Record<string, number>
  recentActivity: AuditEvent[]
}
