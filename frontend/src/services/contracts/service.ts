import type * as D from '../../types/domain/models'

const errors = {
  bad_request: [400, 'The request is invalid.'],
  unauthorised: [401, 'The demo sign-in details were not accepted.'],
  disabled: [403, 'This demonstration account is disabled.'],
  forbidden: [403, 'This demo role cannot perform that action.'],
  not_found: [404, 'The record could not be found.'],
  conflict: [409, 'The record conflicts with existing data.'],
  validation: [422, 'Check the supplied fields.'],
  internal: [500, 'The mock operation could not be completed.'],
  unavailable: [503, 'Mock storage or service is unavailable.'],
  recovery: [503, 'Stored demo data requires an explicit reset or reload.'],
  rate_limited: [429, 'Too many requests. Try again shortly.'],
  timeout: [504, 'The request timed out.'],
  cancelled: [499, 'The request was cancelled.'],
  not_integrated: [501, 'This capability is not yet integrated with the real backend API.'],
} as const

export type ErrorCode = keyof typeof errors
export class ServiceError extends Error {
  readonly status
  readonly translationKey
  constructor(
    readonly code: ErrorCode,
    readonly fields?: Readonly<Record<string, string>>,
    readonly resource?: D.Id,
  ) {
    super(errors[code][1])
    this.name = 'ServiceError'
    this.status = errors[code][0]
    this.translationKey = 'mock.errors.' + code
  }
}
export interface Page<T> {
  items: T[]
  total: number
  offset: number
  limit: number
}
export interface Query<T> {
  search?: string
  filter?: Partial<T>
  sort?: { field: keyof T; direction: 'asc' | 'desc' }
  offset?: number
  limit?: number
}
export interface ReadService<T> {
  list(query?: Query<T>): Promise<Page<T>>
  get(id: D.Id): Promise<T>
}
export type ComplaintInput = Omit<D.Complaint, 'id' | 'createdAt' | 'status'>
export type OfficerInput = Omit<D.Officer, 'id'> & {
  password?: string
  confirmPassword?: string
}
export interface OfficerProfileUpdate {
  username: string
  name: string
}
export interface Actor {
  officerId: D.Id
}
export interface SpecialistResultResponse {
  investigation: D.Investigation
  sourceReference: string
  ownerName: string
  agent: D.SpecialistAgent
  availability: D.SpecialistAvailability
  execution: D.AgentExecution | null
  record: D.SpecialistResultRecord | null
  isLegacyHistorical: boolean
}
export interface DatabaseInfo {
  version: number
  source: 'mock'
  bytes: number
  recovery: boolean
  writable: boolean
  counts: Record<keyof D.Db, number>
  config: D.MockConfig
}
export type AuthEvent =
  'logout' | 'switch-account' | 'expired' | 'invalid-session' | 'route-denied'
export interface Services {
  authentication: {
    current(): Promise<D.Officer>
    record(event: AuthEvent, route?: string): Promise<void>
    demoAccounts(): readonly {
      username: string
      role: D.OfficerRole
      password: string
    }[]
    verify(
      username: string,
      password: string,
      recovery?: boolean,
    ): Promise<D.AuthenticationSession>
  }
  officers: ReadService<D.Officer> & {
    detail(id: D.Id, actor: Actor): Promise<D.OfficerDetailView>
    create(input: OfficerInput, actor: Actor): Promise<D.Officer>
    update(
      id: D.Id,
      input: OfficerProfileUpdate,
      actor: Actor,
    ): Promise<D.Officer>
    changeRole(
      id: D.Id,
      role: D.OfficerRole,
      actor: Actor,
    ): Promise<D.Officer>
    resetPassword(
      id: D.Id,
      password: string,
      confirmPassword: string,
      actor: Actor,
    ): Promise<D.Officer>
    setActive(id: D.Id, active: boolean, actor: Actor): Promise<D.Officer>
  }
  complaints: ReadService<D.Complaint> & {
    overview(): Promise<D.ComplaintOverviewItem[]>
    detail(id: D.Id): Promise<D.ComplaintDetail>
    create(input: ComplaintInput, actor: Actor): Promise<D.Complaint>
    update(id: D.Id, input: ComplaintInput, actor: Actor): Promise<D.Complaint>
    bulkImport(
      rows: D.BulkImportRowInput[],
      mode: D.BulkImportMode,
      actor: Actor,
    ): Promise<D.BulkImportResult>
    extract(id: D.Id, actor: Actor): Promise<D.ExtractionResult>
    remove(id: D.Id, actor: Actor): Promise<void>
  }
  indicators: ReadService<D.DigitalIndicator> & {
    overview(): Promise<D.IndicatorOverviewItem[]>
    detail(id: D.Id): Promise<D.IndicatorDetail>
    occurrences(complaintId: D.Id): Promise<D.IndicatorOccurrence[]>
  }
  correlation: ReadService<D.CorrelationCluster> & {
    overview(): Promise<D.ClusterOverviewItem[]>
    detail(id: D.Id): Promise<D.ClusterDetail>
    run(
      actor: Actor,
      minComplaints?: number,
    ): Promise<D.CorrelationRunSummary>
    logExport(
      kind: D.CorrelationExportKind,
      count: number,
      actor: Actor,
    ): Promise<void>
    graph(clusterId?: D.Id): Promise<D.CorrelationRelationship[]>
  }
  investigations: ReadService<D.Investigation> & {
    overview(): Promise<D.InvestigationOverviewItem[]>
    detail(id: D.Id): Promise<D.InvestigationDetail>
    start(
      scope: D.InvestigationScope,
      actor: Actor,
      config?: D.InvestigationConfigInput,
    ): Promise<D.Investigation>
    execute(
      id: D.Id,
      actor: Actor,
      options?: { scenario?: D.ExecutionScenario },
    ): Promise<{
      runId: D.Id
      investigationId: D.Id
      scenario: D.ExecutionScenario
    }>
    cancel(
      id: D.Id,
      actor: Actor,
      reason?: string,
    ): Promise<D.Investigation>
  }
  agents: {
    list(investigationId: D.Id): Promise<D.AgentExecution[]>
    findings(investigationId: D.Id): Promise<D.AgentFinding[]>
    monitor(investigationId: D.Id): Promise<D.AgentMonitorSnapshot>
    workflow(): readonly D.WorkflowAgentDefinition[]
    recover(): Promise<D.Id[]>
  }
  intelligence: {
    website(indicatorId: D.Id): Promise<D.WebsiteIntelligence>
    domain(indicatorId: D.Id): Promise<D.DomainIntelligence>
    infrastructure(): Promise<D.InfrastructureIntelligence[]>
    payment(indicatorId: D.Id): Promise<D.PaymentIntelligence>
    context(investigationId: D.Id): Promise<D.AIContextualAnalysis>
    overview(investigationId: D.Id): Promise<D.InvestigationIntelligenceOverview>
    result(
      investigationId: D.Id,
      agent: D.SpecialistAgent,
    ): Promise<SpecialistResultResponse>
  }
  risk: ReadService<D.RiskAssessment> & {
    overview(): Promise<D.RiskOverviewItem[]>
    detail(investigationId: D.Id): Promise<D.InvestigationRiskDetail>
  }
  evidence: ReadService<D.EvidenceRecord> & {
    overview(): Promise<D.EvidenceOverviewItem[]>
    detail(id: D.Id): Promise<D.EvidenceDetailView>
    verify(id: D.Id, actor: Actor): Promise<D.EvidenceIntegrityResult>
    batchVerify(
      ids: D.Id[],
      actor: Actor,
    ): Promise<D.EvidenceIntegrityResult[]>
    download(id: D.Id): Promise<Blob>
  }
  reviews: ReadService<D.OfficerReview> & {
    queue(): Promise<D.ReviewQueueEntry[]>
    detail(investigationId: D.Id): Promise<D.ReviewDetailView>
    history(): Promise<
      Array<{
        review: D.OfficerReview
        sourceReference: string
        ownerName: string
        reviewerName: string
      }>
    >
    submit(
      investigationId: D.Id,
      actor: Actor,
      note?: string,
    ): Promise<D.Investigation>
    decide(
      id: D.Id,
      decision: D.ReviewDecision,
      comment: string,
      actor: Actor,
      options?: {
        checklist?: D.ReviewChecklist
        correctionReason?: string
      },
    ): Promise<D.OfficerReview>
  }
  reports: ReadService<D.InvestigationReport> & {
    overview(): Promise<D.ReportOverviewItem[]>
    generate(
      investigationId: D.Id,
      options: { reportType: D.ReportType; language: 'en' | 'ta' },
      actor: Actor,
    ): Promise<D.InvestigationReport>
  }
  audit: {
    list(
      query: Query<D.AuditEvent> | undefined,
      actor: Actor,
    ): Promise<Page<D.AuditEvent>>
    all(actor: Actor): Promise<{
      events: D.AuditEvent[]
      officers: Record<string, string>
    }>
    detail(id: D.Id, actor: Actor): Promise<D.AuditDetailView>
    logExport(
      format: 'csv' | 'json',
      recordCount: number,
      scopeSummary: string,
      actor: Actor,
    ): Promise<void>
  }
  notifications: ReadService<D.Notification> & {
    mark(id: D.Id): Promise<void>
    markAll(): Promise<void>
    unread(): Promise<number>
  }
  dashboard: {
    summary(filter?: D.DashboardFilter): Promise<D.DashboardSummary>
  }
  system: {
    list(): Promise<D.SystemHealth[]>
    localAI(): Promise<D.SystemHealth>
    diagnostics(): Promise<D.SystemDiagnosticsInfo>
  }
  prototype: {
    info(): Promise<DatabaseInfo>
    configure(config: D.MockConfig): Promise<void>
    reset(action: 'empty' | 'seed', confirmed: true): Promise<void>
  }
}
