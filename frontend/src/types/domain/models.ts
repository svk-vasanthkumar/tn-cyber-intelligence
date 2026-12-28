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
  createdAt?: IsoDate
  updatedAt?: IsoDate
  sessionVersion?: number
  credentialUpdatedAt?: IsoDate
  /** Stored only inside the mock database for PBKDF2-SHA256 verification; never returned to UI callers or exports. */
  credentialScheme?: 'pbkdf2-sha256'
  credentialSalt?: string
  credentialIterations?: number
  credentialHash?: string
}
export interface AuthenticationSession {
  officer: Officer
  issuedAt: IsoDate
  source: 'mock' | 'api'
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
export type InvestigationPriority = 'standard' | 'elevated' | 'urgent'
export interface InvestigationScopeSnapshot {
  capturedAt: IsoDate
  sourceKind: 'complaint' | 'cluster'
  sourceId: Id
  complaintIds: Id[]
  indicatorIds: Id[]
}
export type InvestigationScope =
  { kind: 'complaint'; complaintId: Id } | { kind: 'cluster'; clusterId: Id }
export type ExecutionScenario =
  | 'normal'
  | 'ai-unavailable'
  | 'ai-timeout'
  | 'recoverable-failure'
  | 'terminal-failure'
  | 'insufficient-source'
export interface ExecutionRun {
  runId: Id
  workflowVersion: string
  initiatedBy: Id
  scenario: ExecutionScenario
  startedAt: IsoDate
  lastTransitionAt: IsoDate
  completedAt: IsoDate | null
  currentAgent: AgentName | null
  fastMode: boolean
  cancelledBy?: Id
  terminalOutcome?: InvestigationStatus
}
export interface Investigation {
  id: Id
  scope: InvestigationScope
  status: InvestigationStatus
  investigatorId: Id
  createdAt: IsoDate
  updatedAt: IsoDate
  title?: string
  objective?: string
  priority?: InvestigationPriority
  cancellationReason?: string
  scopeSnapshot?: InvestigationScopeSnapshot
  executionRun?: ExecutionRun
  reviewSubmission?: ReviewSubmission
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
  | 'waiting'
  | 'running'
  | 'completed'
  | 'failed'
  | 'timeout'
  | 'cancelled'
  | 'skipped'
export type AgentExecutionMode = 'deterministic' | 'mock' | 'fallback'
export interface AgentExecution {
  id: Id
  investigationId: Id
  agent: AgentName
  status: AgentStatus
  attempts: number
  startedAt: IsoDate
  elapsedMs: number | null
  completedAt?: IsoDate | null
  executionMode?: AgentExecutionMode
  fallbackReason?: string | null
  skipReason?: string | null
  errorMessage?: string | null
  summary?: string
  inputCount?: number
  outputCategory?: string
  warnings?: string[]
  deferredNotice?: string
  runId?: Id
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
export type RiskDimension =
  | 'website'
  | 'domain'
  | 'payment'
  | 'correlation'
  | 'context'
export interface RiskContribution {
  dimension: RiskDimension
  flagCode: string
  reason: string
  weight: number
  points: number
  reference: string
  agent: AgentName
  observationId?: Id
  complaintIds: Id[]
  indicatorIds: Id[]
}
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
  runId?: Id
  modelVersion?: string
  rawScore?: number
  capped?: boolean
  dimensions?: Record<RiskDimension, number | null>
  contributions?: RiskContribution[]
  coverage?: RiskDimension[]
  missing?: string[]
  deduplicatedFlags?: string[]
  interpretation?: string
  verificationStatus?: 'preliminary_unverified'
  limitations?: string[]
}
export type EvidenceArtifactType =
  | 'complaint_scope'
  | 'indicators'
  | 'correlation'
  | 'website'
  | 'website_html'
  | 'domain'
  | 'payment'
  | 'context'
  | 'risk'
  | 'results'
  | 'legacy'
export interface EvidenceRecord {
  id: Id
  investigationId: Id
  sourceReference: string
  contentReference: Id
  kind: 'synthetic_text' | 'synthetic_html' | 'synthetic_json'
  contentType: 'text/plain' | 'text/html' | 'application/json'
  bytes: number
  sha256: string
  collectedAt: IsoDate
  integrity: 'unchecked' | 'verified' | 'modified'
  runId?: Id
  fileName?: string
  artifactType?: EvidenceArtifactType
  sourceAgent?: AgentName | 'legacy'
  sourceRecordId?: Id
  relatedComplaintIds?: Id[]
  relatedIndicatorIds?: Id[]
  lastVerifiedAt?: IsoDate | null
  lastComputedSha256?: string | null
  synthetic?: true
}
export interface EvidenceContent {
  id: Id
  text: string
}
export interface EvidenceIntegrityResult {
  evidenceId: Id
  intact: boolean
  computedSha256: string
  payloadMissing?: boolean
  byteSize?: number
  verifiedAt?: IsoDate
}
export interface RiskOverviewItem {
  investigation: Investigation
  sourceReference: string
  ownerName: string
  assessment: RiskAssessment | null
  availability:
    | 'not_assessed'
    | 'waiting'
    | 'running'
    | 'available'
    | 'partial_inputs'
    | 'failed'
    | 'historical_incomplete'
  coverageCount: number
  contributionCount: number
  isHistorical: boolean
}
export interface InvestigationRiskDetail {
  item: RiskOverviewItem
  execution: AgentExecution | null
  policySnapshot: {
    weights: Record<string, number>
    thresholds: readonly [number, number, number]
    version: string
  }
}
export interface EvidenceOverviewItem {
  record: EvidenceRecord
  sourceReference: string
  investigationStatus: InvestigationStatus
  ownerName: string
  payloadAvailable: boolean
  isHistorical: boolean
}
export interface EvidenceDetailView {
  item: EvidenceOverviewItem
  contentText: string | null
  contentTruncated: boolean
  activity: AuditEvent[]
  downloadAllowed: boolean
  downloadFileName: string
}
export type ReviewWorkflowState =
  | 'not_submitted'
  | 'pending'
  | 'approved'
  | 'returned'
  | 'rejected'
export interface ReviewQueueEntry {
  investigation: Investigation
  sourceReference: string
  ownerName: string
  reviewState: ReviewWorkflowState
  riskLevel: RiskLevel | null
  riskScore: number | null
  evidenceCount: number
  evidenceModifiedCount: number
  evidenceUncheckedCount: number
  eligibleForCurrentOfficer: boolean
  selfOwned: boolean
  latestReview: OfficerReview | null
  submittedAt: IsoDate | null
}
export interface ReviewDetailView {
  entry: ReviewQueueEntry
  reviews: OfficerReview[]
  reviewerNames: Record<string, string>
  complaints: Complaint[]
  indicatorCount: number
  executions: AgentExecution[]
  specialistOverview: InvestigationIntelligenceOverview | null
  risk: RiskAssessment | null
  evidence: EvidenceRecord[]
  reports: InvestigationReport[]
  canSubmit: boolean
  canDecide: boolean
}
export interface ReportOverviewItem {
  report: InvestigationReport
  sourceReference: string
  investigationStatus: InvestigationStatus
  ownerName: string
  reviewDecision: ReviewDecision | null
  isLatest: boolean
  isHistorical: boolean
}
export type ReviewDecision = 'approved' | 'returned' | 'rejected'
export interface ReviewSubmission {
  submittedBy: Id
  submittedAt: IsoDate
  runId: Id | null
  note?: string
  revision: number
}
export interface ReviewChecklist {
  complaintsInspected: boolean
  intelligenceInspected: boolean
  riskInspected: boolean
  evidenceIntegrityInspected: boolean
  conclusionsReviewed: boolean
}
export interface ReviewEvidenceSnapshot {
  total: number
  verified: number
  modified: number
  missing: number
  checkedAt: IsoDate
}
export interface OfficerReview {
  id: Id
  investigationId: Id
  reviewerId: Id
  decision: ReviewDecision
  comment: string
  createdAt: IsoDate
  runId?: Id | null
  revision?: number
  previousReviewId?: Id | null
  correctionReason?: string | null
  checklist?: ReviewChecklist
  evidenceSnapshot?: ReviewEvidenceSnapshot
  riskAssessmentId?: Id | null
}
export type ReportType = 'preliminary' | 'officer-reviewed' | 'rejected-summary'
export interface ReportSnapshot {
  schemaVersion: string
  reportId: Id
  version: number
  reportType: ReportType
  investigationId: Id
  executionStatus: InvestigationStatus
  reviewStatus: 'not_submitted' | 'pending' | ReviewDecision
  generatedAt: IsoDate
  language: 'en' | 'ta'
  executiveSummary: string
  scopeSummary: {
    sourceKind: 'complaint' | 'cluster'
    sourceReference: string
    complaintReferences: string[]
    indicatorCount: number
    clusterIds: string[]
  }
  agentOutcomes: Array<{
    agent: AgentName
    status: AgentStatus
    executionMode?: AgentExecutionMode
    elapsedMs: number | null
  }>
  specialistSummary: Array<{
    agent: SpecialistAgent
    availability: SpecialistAvailability
    sourceCount: number
    observationCount: number
    highlights: string[]
  }>
  riskSummary: {
    score: number | null
    level: RiskLevel | null
    modelVersion: string | null
    contributions: Array<{
      dimension: RiskDimension
      flagCode: string
      points: number
    }>
    missing: string[]
  }
  evidenceManifest: Array<{
    id: Id
    fileName: string
    artifactType: string
    bytes: number
    sha256: string
    integrity: EvidenceRecord['integrity']
    collectedAt: IsoDate
  }>
  officerReview: {
    reviewerName: string
    decision: ReviewDecision
    comment: string
    timestamp: IsoDate
    revision: number
  } | null
  limitations: string[]
  recommendations: string
  disclaimer: string
}
export interface InvestigationReport {
  id: Id
  investigationId: Id
  reviewId: Id | null
  classification: 'preliminary' | 'officer-reviewed'
  summary: string
  createdAt: IsoDate
  version?: number
  reportType?: ReportType
  runId?: Id | null
  generatedBy?: Id | null
  language?: 'en' | 'ta'
  previousReportId?: Id | null
  snapshot?: ReportSnapshot
  snapshotSha256?: string | null
  synthetic?: true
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
export type NotificationLabel =
  | 'sampleComplaint'
  | 'sampleCluster'
  | 'sampleReport'
  | 'executionCompleted'
  | 'executionPartial'
  | 'executionFailed'
  | 'executionCancelled'
  | 'reviewSubmitted'
  | 'reviewApproved'
  | 'reviewReturned'
  | 'reviewRejected'
export interface Notification {
  id: Id
  label: NotificationLabel
  resource: {
    kind: 'complaint' | 'cluster' | 'report' | 'investigation'
    id: Id
  }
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
  'recoverable-failure',
  'terminal-failure',
  'insufficient-source',
] as const
export type Scenario = (typeof scenarios)[number]
export interface MockConfig {
  latencyMs: number
  scenario: Scenario
}
export type SpecialistAgent = 'website' | 'domain' | 'payment' | 'context'
export type SpecialistAvailability =
  | 'not_executed'
  | 'waiting'
  | 'running'
  | 'available'
  | 'fallback'
  | 'skipped'
  | 'failed'
  | 'insufficient'
  | 'historical_unavailable'
export type ObservationSeverity = 'info' | 'notice' | 'warning'
export interface SourceProvenance {
  sourceType:
    | 'complaint'
    | 'indicator'
    | 'synthetic_fixture'
    | 'derived_observation'
  sourceId: Id
  fixtureId: Id | null
  investigationId: Id
  agent: SpecialistAgent
  runId: Id
  analysisMethod: 'deterministic_rule' | 'offline_fixture' | 'mock_structured' | 'deterministic_fallback'
  analyzedAt: IsoDate
  complaintIds: Id[]
  indicatorIds: Id[]
  synthetic: true
}
export interface SpecialistObservation {
  id: Id
  investigationId: Id
  runId: Id
  agent: SpecialistAgent
  code: string
  category: string
  severity: ObservationSeverity
  titleKey: string
  description: string
  excerpt: string | null
  relatedComplaintIds: Id[]
  relatedIndicatorIds: Id[]
  sourceReference: string
  verificationStatus: 'preliminary_unverified'
  limitations: string[]
  provenance: SourceProvenance
}
export interface WebsiteFormInfo {
  index: number
  action: string
  method: string
  externalAction: boolean
  fieldCategories: string[]
  hasPasswordField: boolean
  hasPaymentField: boolean
  hasLoginField: boolean
}
export interface WebsiteTargetResult {
  targetId: Id
  indicatorId: Id
  url: string
  normalizedUrl: string
  host: string
  https: boolean
  tlsVerified: null
  fixtureId: Id | null
  fixtureAvailable: boolean
  htmlLength: number | null
  htmlSha256: string | null
  htmlExcerpt: string | null
  pageTitle: string | null
  documentLanguage: string | null
  metadata: Record<string, string>
  forms: WebsiteFormInfo[]
  formCount: number
  externalReferences: string[]
  redirectIndicators: string[]
  keywords: string[]
  flags: string[]
  unknown: string[]
  limitations: string[]
  observations: SpecialistObservation[]
  provenance: SourceProvenance
}
export interface DomainDnsRecord {
  type: 'A' | 'AAAA' | 'CNAME' | 'NS' | 'MX' | 'TXT'
  value: string
  classification?: string
}
export interface DomainTlsMetadata {
  available: boolean
  issuer: string | null
  subject: string | null
  validFrom: IsoDate | null
  validTo: IsoDate | null
  verified: null
}
export interface DomainTargetResult {
  targetId: Id
  indicatorId: Id
  host: string
  parentEstimate: string | null
  subdomain: string | null
  fixtureId: Id | null
  fixtureAvailable: boolean
  registrar: string | null
  registrationDate: IsoDate | null
  expirationDate: IsoDate | null
  ageDays: number | null
  ageVerified: boolean
  nameservers: string[]
  addresses: Record<string, string>
  aliases: string[]
  dnsRecords: DomainDnsRecord[]
  asn: number | null
  hosting: string | null
  tls: DomainTlsMetadata
  flags: string[]
  unknown: string[]
  limitations: string[]
  relatedComplaintIds: Id[]
  observations: SpecialistObservation[]
  provenance: SourceProvenance
}
export interface InfrastructureGroup {
  sharedKey: string
  kind: 'ip' | 'nameserver' | 'alias' | 'asn'
  hosts: string[]
}
export interface PaymentIdentifierDetail {
  indicatorId: Id | null
  value: string
  kind: 'upi' | 'bitcoin_candidate' | 'ethereum_candidate'
  providerHint: string
  occurrenceCount: number
  complaintIds: Id[]
  sharedAcrossComplaints: boolean
  checksumStatus: string | null
  supportingExcerpts: string[]
}
export interface PaymentResultPayload {
  identifiers: PaymentIdentifierDetail[]
  keywords: string[]
  uriCount: number
  flags: string[]
  sharedHandles: string[]
  accountVerified: null
  unknown: string[]
  limitations: string[]
}
export interface ContextComplaintResult {
  complaintId: Id
  complaintReference: string
  originalNarrative: string
  languageHint: 'Tamil/mixed' | 'English/other'
  mode: 'mock' | 'fallback' | 'insufficient'
  fallbackReason: 'model_unavailable' | 'timeout' | null
  model: string
  summary: string
  preliminaryCategory: 'phishing' | 'investment' | 'payment' | 'other' | 'unknown'
  flags: ('urgency' | 'credential_request' | 'advance_fee')[]
  mentionedIndicators: string[]
  requestedActions: string[]
  mentionedChannels: string[]
  paymentMechanisms: string[]
  supportingExcerpts: string[]
  missingInformation: string[]
  limitations: string[]
  inputTruncated: boolean
  observations: SpecialistObservation[]
  provenance: SourceProvenance
}
export interface SpecialistResultRecord {
  id: Id
  investigationId: Id
  runId: Id
  agent: SpecialistAgent
  availability: SpecialistAvailability
  analysisMode: 'deterministic' | 'mock' | 'fallback'
  fallbackReason: string | null
  analyzedAt: IsoDate
  sourceCount: number
  observationCount: number
  limitations: string[]
  observations: SpecialistObservation[]
  website?: WebsiteTargetResult[]
  domain?: {
    targets: DomainTargetResult[]
    sharedInfrastructure: InfrastructureGroup[]
  }
  payment?: PaymentResultPayload
  context?: {
    complaints: ContextComplaintResult[]
    aggregatePatterns: string[]
    missingInformation: string[]
  }
}
export interface SpecialistSlotSummary {
  agent: SpecialistAgent
  availability: SpecialistAvailability
  executionStatus: AgentStatus | 'not_run'
  analysisMode: 'deterministic' | 'mock' | 'fallback' | null
  fallbackReason: string | null
  sourceCount: number
  observationCount: number
  analyzedAt: IsoDate | null
  resultId: Id | null
  isLegacyHistorical: boolean
  route: string
}
export interface InvestigationIntelligenceOverview {
  investigation: Investigation
  sourceReference: string
  ownerName: string
  slots: Record<SpecialistAgent, SpecialistSlotSummary>
  totalObservations: number
  totalSources: number
  completedSpecialists: number
  fallbackUsed: boolean
  hasLegacyFindingsOnly: boolean
  legacyFindingsCount: number
  hasHistoricalRisk: boolean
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
  specialistResults?: SpecialistResultRecord[]
}
export type DashboardDatePreset =
  'all' | 'today' | '7d' | '30d' | '90d' | 'custom'
export interface DashboardFilter {
  datePreset?: DashboardDatePreset
  fromDate?: string
  toDate?: string
  district?: string
  category?: ComplaintCategory | 'unclassified' | ''
  investigationStatus?: InvestigationStatus | ''
}
export interface NormalizedDashboardFilter {
  datePreset: DashboardDatePreset
  fromDate: string | null
  toDate: string | null
  district: string | null
  category: ComplaintCategory | 'unclassified' | null
  investigationStatus: InvestigationStatus | null
}
export interface IndicatorFrequency {
  id: Id
  type: IndicatorType
  normalized: string
  occurrenceCount: number
  complaintCount: number
}
export interface ClusterSummary {
  id: Id
  complaintCount: number
  indicatorCount: number
}
export interface InvestigationSummaryItem {
  id: Id
  scope: InvestigationScope
  status: InvestigationStatus
  investigatorId: Id
  riskLevel: RiskLevel | null
  riskScore: number | null
  reviewed: boolean
  evidenceCount: number
  completedAgents: number
  totalAgents: number
  createdAt: IsoDate
  updatedAt: IsoDate
}
export interface AttentionItem {
  kind: 'complaint_pending' | 'investigation_partial' | 'evidence_modified'
  id: Id
  label: string
  reference: string
  status: string
  createdAt: IsoDate
}
export interface ReviewQueueItem {
  investigationId: Id
  scope: InvestigationScope
  status: InvestigationStatus
  investigatorId: Id
  riskLevel: RiskLevel | null
  riskScore: number | null
  evidenceCount: number
  evidenceModifiedCount: number
  evidenceUncheckedCount: number
  createdAt: IsoDate
}
export interface ReviewSummaryItem {
  id: Id
  investigationId: Id
  reviewerId: Id
  decision: ReviewDecision
  createdAt: IsoDate
}
export interface FindingSummaryItem {
  id: Id
  investigationId: Id
  summary: string
  source: 'synthetic'
  evidenceCount: number
  riskLevel: RiskLevel | null
  riskScore: number | null
  createdAt: IsoDate
}
export interface AdminDashboardStats {
  totalOfficers: number
  activeOfficers: number
  disabledOfficers: number
  officersByRole: Record<string, number>
  auditEventCount: number
  auditByOutcome: Record<string, number>
  auditByAction: Record<string, number>
  availableServices: number
  totalServices: number
  systemServices: SystemHealth[]
  accountSummary: Officer[]
  recentAuditEvents: AuditEvent[]
  prototypeDb: {
    complaints: number
    indicators: number
    occurrences: number
    clusters: number
    investigations: number
    evidence: number
    reviews: number
    reports: number
    audit: number
    notifications: number
  }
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
  generatedAt: IsoDate
  timezone: 'Asia/Kolkata'
  appliedFilter: NormalizedDashboardFilter
  availableDistricts: string[]
  availableCategories: string[]
  complaintsByStatus: Record<string, number>
  pendingExtractionCount: number
  assignedComplaints: number | null
  indicatorOccurrences: number
  indicatorsByType: Record<string, number>
  clusterCount: number
  sharedIndicatorCount: number
  topIndicators: IndicatorFrequency[]
  largestClusters: ClusterSummary[]
  ownedInvestigationsCount: number
  activeInvestigationsCount: number
  completedOrPartialCount: number
  investigationsAwaitingReview: number
  withRiskAssessmentCount: number
  highRiskFindingsCount: number
  byAgentStatus: Record<string, number>
  ownedInvestigations: InvestigationSummaryItem[]
  recentComplaints: Complaint[]
  recentEvidence: EvidenceRecord[]
  recentFindings: FindingSummaryItem[]
  casesRequiringAttention: AttentionItem[]
  evidenceByIntegrity: Record<string, number>
  evidenceIntegrityWarnings: EvidenceRecord[]
  eligiblePendingReviews: number
  highRiskPendingReviews: number
  totalReviews: number
  approvedReviews: number
  returnedReviews: number
  reviewDecisionDistribution: Record<string, number>
  pendingReviewByRisk: Record<string, number>
  reviewActivityByDate: Record<string, number>
  priorityReviewQueue: ReviewQueueItem[]
  recentReviews: ReviewSummaryItem[]
  adminStats: AdminDashboardStats | null
}
export interface ComplaintOverviewItem {
  complaint: Complaint
  indicatorCount: number
  investigationCount: number
  clusterCount: number
}
export interface IndicatorOccurrenceWithMeta {
  occurrence: IndicatorOccurrence
  indicator: DigitalIndicator
  totalOccurrences: number
  complaintCount: number
}
export type ComplaintEditLockReason =
  'completed_investigation' | 'reviewed_evidence' | 'linked_records' | null
export interface ComplaintDetail {
  complaint: Complaint
  indicators: IndicatorOccurrenceWithMeta[]
  clusters: CorrelationCluster[]
  investigations: Investigation[]
  evidence: EvidenceRecord[]
  activity: AuditEvent[]
  narrativeLocked: boolean
  editBlockedReason: ComplaintEditLockReason
}
export type BulkImportMode = 'valid_only' | 'strict'
export interface BulkImportRowInput {
  rowNumber: number
  reference: string
  description: string
  district: string
  category: ComplaintCategory | null
  source: ComplaintSource
  language: Complaint['language']
  createdAt?: IsoDate
}
export interface BulkImportRowResult {
  rowNumber: number
  reference: string
  outcome: 'imported' | 'duplicate' | 'invalid'
  reason?: string
}
export interface BulkImportResult {
  mode: BulkImportMode
  totalProcessed: number
  importedCount: number
  duplicateCount: number
  invalidCount: number
  skippedCount: number
  completedAt: IsoDate
  persisted: boolean
  outcome: 'completed' | 'partial' | 'rejected' | 'failed'
  rows: BulkImportRowResult[]
  importedIds: Id[]
  errorCode?: string
}
export interface ExtractionItem {
  indicatorId: Id
  occurrenceId: Id
  type: IndicatorType
  value: string
  normalized: string
  context: string
  status: 'created' | 'existing'
}
export interface ExtractionResult {
  complaintId: Id
  reference: string
  totalDetected: number
  newlySaved: number
  duplicates: number
  status: 'extracted'
  completedAt: IsoDate
  preliminary: true
  indicators: ExtractionItem[]
}
export interface IndicatorOverviewItem {
  indicator: DigitalIndicator
  complaintCount: number
  occurrenceCount: number
  firstSeenAt: IsoDate | null
  lastSeenAt: IsoDate | null
  districts: string[]
  complaintReferences: string[]
  clusterIds: Id[]
  isShared: boolean
  isHighFrequency: boolean
}
export interface IndicatorComplaintOccurrence {
  occurrence: IndicatorOccurrence
  complaint: Complaint
}
export interface IndicatorDetail {
  overview: IndicatorOverviewItem
  occurrences: IndicatorComplaintOccurrence[]
  clusters: CorrelationCluster[]
  investigations: Investigation[]
  activity: AuditEvent[]
}
export interface ClusterOverviewItem {
  cluster: CorrelationCluster
  complaintCount: number
  sharedIndicatorCount: number
  indicatorTypeCounts: Record<string, number>
  districts: string[]
  firstSeenAt: IsoDate | null
  lastSeenAt: IsoDate | null
  linkedInvestigationCount: number
  investigationStatuses: InvestigationStatus[]
  hasHighFrequencyIndicator: boolean
  isPreservedInvestigated: boolean
}
export interface ComplaintPairRelationship {
  kind: 'direct' | 'indirect'
  sourceComplaintId: Id
  sourceReference: string
  targetComplaintId: Id
  targetReference: string
  supportingIndicatorIds: Id[]
  viaComplaintIds: Id[]
}
export interface ClusterDetail {
  overview: ClusterOverviewItem
  complaints: Complaint[]
  indicators: IndicatorOverviewItem[]
  directRelationships: ComplaintPairRelationship[]
  indirectRelationships: ComplaintPairRelationship[]
  investigations: Investigation[]
  activity: AuditEvent[]
}
export interface CorrelationRunSummary {
  eligibleComplaints: number
  canonicalIndicators: number
  sharedIndicators: number
  existingClusters: number
  createdCount: number
  updatedCount: number
  unchangedCount: number
  preservedInvestigatedCount: number
  totalClusters: number
  completedAt: IsoDate
  preliminary: true
}
export type CorrelationExportKind =
  'indicators_csv' | 'relationships_csv' | 'graph_json'
export interface InvestigationConfigInput {
  title?: string
  objective?: string
  priority?: InvestigationPriority
}
export interface InvestigationOverviewItem {
  investigation: Investigation
  sourceReference: string
  ownerName: string
  completedAgents: number
  totalAgents: number
  riskLevel: RiskLevel | null
  riskScore: number | null
  evidenceCount: number
  reviewDecision: ReviewDecision | null
  hasReport: boolean
  canCancel: boolean
}
export interface InvestigationTimelineItem {
  id: Id
  kind:
    | 'created'
    | 'agent'
    | 'risk'
    | 'evidence'
    | 'review'
    | 'report'
    | 'audit'
  label: string
  status: string
  timestamp: IsoDate
  detail?: string
}
export interface InvestigationDetail {
  overview: InvestigationOverviewItem
  complaints: Complaint[]
  indicators: IndicatorOverviewItem[]
  clusters: CorrelationCluster[]
  executions: AgentExecution[]
  findings: AgentFinding[]
  risk: RiskAssessment | null
  evidence: EvidenceRecord[]
  review: OfficerReview | null
  report: InvestigationReport | null
  timeline: InvestigationTimelineItem[]
  currentIndicatorCount: number
}
export interface WorkflowAgentDefinition {
  id: AgentName
  order: number
  dependencies: AgentName[]
  conditional: boolean
  conditionKey: 'hasUrl' | 'hasHost' | 'hasPaymentSignal' | null
  required: boolean
  retryable: boolean
  fallbackSupported: boolean
  outputCategory: string
  simulatedDurationMs: number
  fastDurationMs: number
  backendReference: string
  deferredPhase: string | null
}
export interface ExecutionTimelineEvent {
  id: Id
  agent: AgentName | null
  category: 'lifecycle' | 'agent' | 'fallback' | 'error' | 'cancel' | 'skip'
  status: string
  message: string
  timestamp: IsoDate
}
export interface AgentMonitorSnapshot {
  investigation: Investigation
  sourceReference: string
  ownerName: string
  complaintCount: number
  indicatorCount: number
  executions: AgentExecution[]
  events: ExecutionTimelineEvent[]
  configuredScenario: ExecutionScenario
  canStart: boolean
  canCancel: boolean
  isLegacySeededRunning: boolean
  recoveredAt: IsoDate | null
}
export interface OfficerDetailView {
  officer: Officer
  lastRecordedLoginAt: IsoDate | null
  loginCount: number
  isProtectedLastAdmin: boolean
  investigations: Array<{
    id: Id
    sourceReference: string
    status: InvestigationStatus
    createdAt: IsoDate
    updatedAt: IsoDate
  }>
  reviews: Array<{
    id: Id
    investigationId: Id
    decision: ReviewDecision
    createdAt: IsoDate
  }>
  auditEvents: AuditEvent[]
  permissions: readonly Permission[]
}
export interface AuditDetailView {
  event: AuditEvent
  actorName: string | null
  resourceExists: boolean
  resourceRoute: string | null
  resourceLabel: string | null
}
export interface SystemDiagnosticsInfo {
  checkedAt: IsoDate
  browser: {
    localStorageAvailable: boolean
    webCryptoAvailable: boolean
    webLocksAvailable: boolean
    storageEstimate: {
      usageBytes: number
      quotaBytes: number
    } | null
  }
  aiConfig: {
    model: string
    host: string
    port: number
    timeoutSeconds: number
    timeoutRange: string
    keepAliveSeconds: number
    keepAliveRange: string
    numCtx: number
    numThread: number
    numPredict: number
    numGpu: number
    temperature: number
    maxInputBytes: number
    concurrencyGuard: string
    fallbackPolicy: string
    sourceFile: string
  }
  backendTarget: {
    projectName: string
    projectVersion: string
    apiPrefix: string
    maxUploadSizeBytes: number
    maxUploadRows: number
    allowedExtensions: readonly string[]
    tokenMinutesDefault: number
    sourceFile: string
  }
}
