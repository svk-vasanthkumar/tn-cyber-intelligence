import { agentNames, categories, type Db } from '../../types/domain/models'
import { ServiceError } from '../contracts/service'
import { riskLevel } from './seed'
import { validateSpecialistResults } from './specialists/validation'
import { validateRiskExtensions } from './risk/validation'
import { validateEvidenceExtensions } from './artifacts/validation'

function requireValid(value: unknown): asserts value {
  if (!value) throw new ServiceError('validation')
}
const oneOf = (v: unknown, list: readonly string[]) =>
  typeof v === 'string' && list.includes(v)
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0
const date = (v: unknown) =>
  typeof v === 'string' &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v
function unique(values: string[]) {
  requireValid(new Set(values).size === values.length)
}

const fields = {
  officers: ['username', 'name', 'role'],
  complaints: [
    'reference',
    'description',
    'district',
    'language',
    'source',
    'status',
  ],
  indicators: ['type', 'normalized'],
  occurrences: ['indicatorId', 'complaintId', 'value'],
  clusters: [],
  investigations: ['status', 'investigatorId'],
  executions: ['investigationId', 'agent', 'status'],
  findings: ['executionId', 'summary', 'source'],
  risk: ['investigationId', 'level'],
  evidence: [
    'investigationId',
    'sourceReference',
    'contentReference',
    'kind',
    'contentType',
    'sha256',
    'integrity',
  ],
  contents: ['text'],
  reviews: ['investigationId', 'reviewerId', 'decision', 'comment'],
  reports: ['investigationId', 'classification', 'summary'],
  audit: ['action', 'resourceType', 'outcome', 'description'],
  notifications: ['label'],
  system: ['status'],
} satisfies Record<Exclude<keyof Db, 'specialistResults'>, string[]>

export function validateDb(value: unknown): asserts value is Db {
  requireValid(typeof value === 'object' && value !== null)
  const record = value as Record<string, unknown>
  for (const [table, required] of Object.entries(fields)) {
    const rows = record[table]
    requireValid(Array.isArray(rows))
    for (const row of rows) {
      requireValid(
        row && text(row.id) && required.every((key) => text(row[key])),
      )
      for (const key of ['createdAt', 'updatedAt', 'startedAt', 'collectedAt'])
        if (key in row) requireValid(date(row[key]))
    }
    unique(rows.map((row) => row.id))
  }
  const d = value as Db
  const ids = <K extends Exclude<keyof Db, 'specialistResults'>>(table: K) =>
    new Set(d[table].map((row) => row.id))
  const officers = ids('officers'),
    complaints = ids('complaints'),
    indicators = ids('indicators')
  const cases = ids('investigations'),
    contents = ids('contents'),
    evidence = ids('evidence')
  const clusters = ids('clusters'),
    reports = ids('reports')
  const relation = new Set(
    d.occurrences.map((row) => row.complaintId + ':' + row.indicatorId),
  )
  requireValid(relation.size === d.occurrences.length)
  unique(d.complaints.map((row) => row.reference.toLowerCase()))
  unique(d.officers.map((row) => row.username.toLowerCase()))
  unique(d.indicators.map((row) => row.type + ':' + row.normalized))
  for (const row of d.officers)
    requireValid(
      typeof row.active === 'boolean' &&
        oneOf(row.role, [
          'administrator',
          'investigator',
          'reviewer',
          'analyst',
        ]) &&
        (row.createdAt === undefined || date(row.createdAt)) &&
        (row.updatedAt === undefined || date(row.updatedAt)) &&
        (row.credentialUpdatedAt === undefined ||
          date(row.credentialUpdatedAt)) &&
        (row.sessionVersion === undefined ||
          (Number.isSafeInteger(row.sessionVersion) &&
            row.sessionVersion >= 0)) &&
        (row.credentialScheme === undefined ||
          row.credentialScheme === 'pbkdf2-sha256') &&
        (row.credentialSalt === undefined ||
          (typeof row.credentialSalt === 'string' &&
            /^[a-f0-9]{16,128}$/i.test(row.credentialSalt))) &&
        (row.credentialIterations === undefined ||
          (Number.isInteger(row.credentialIterations) &&
            row.credentialIterations >= 10000)) &&
        (row.credentialHash === undefined ||
          (typeof row.credentialHash === 'string' &&
            /^[a-f0-9]{64}$/i.test(row.credentialHash))),
    )
  for (const row of d.complaints)
    requireValid(
      date(row.createdAt) &&
        (row.category === null || oneOf(row.category, categories)) &&
        oneOf(row.source, ['manual', 'import', 'synthetic']) &&
        oneOf(row.status, ['pending', 'extracted']) &&
        oneOf(row.language, ['en', 'ta', 'tanglish']),
    )
  for (const row of d.indicators)
    requireValid(
      oneOf(row.type, [
        'url',
        'domain',
        'ip_address',
        'email',
        'phone',
        'upi',
        'ethereum_candidate',
        'bitcoin_candidate',
        'social_profile',
        'messaging_link',
      ]),
    )
  for (const row of d.occurrences)
    requireValid(
      complaints.has(row.complaintId) &&
        indicators.has(row.indicatorId) &&
        date(row.createdAt),
    )
  for (const row of d.clusters) {
    requireValid(
      Array.isArray(row.complaintIds) &&
        Array.isArray(row.indicatorIds) &&
        row.complaintIds.length >= 2 &&
        row.indicatorIds.length >= 1,
    )
    unique(row.complaintIds)
    unique(row.indicatorIds)
    requireValid(
      row.complaintIds.every((c) => complaints.has(c)) &&
        row.indicatorIds.every((i) => indicators.has(i)),
    )
    requireValid(
      row.complaintIds.every((c) =>
        row.indicatorIds.some((i) => relation.has(c + ':' + i)),
      ) &&
        row.indicatorIds.every(
          (i) =>
            row.complaintIds.filter((c) => relation.has(c + ':' + i)).length >=
            2,
        ),
    )
  }
  for (const row of d.investigations) {
    requireValid(
      date(row.createdAt) &&
        date(row.updatedAt) &&
        officers.has(row.investigatorId) &&
        oneOf(row.status, [
          'queued',
          'running',
          'completed',
          'partial',
          'failed',
          'cancelled',
        ]),
    )
    requireValid(
      row.scope?.kind === 'complaint'
        ? complaints.has(row.scope.complaintId)
        : row.scope?.kind === 'cluster' && clusters.has(row.scope.clusterId),
    )
    if (row.priority !== undefined) {
      requireValid(oneOf(row.priority, ['standard', 'elevated', 'urgent']))
    }
    if (row.title !== undefined) {
      requireValid(typeof row.title === 'string' && row.title.length <= 160)
    }
    if (row.objective !== undefined) {
      requireValid(
        typeof row.objective === 'string' && row.objective.length <= 2000,
      )
    }
    if (row.cancellationReason !== undefined) {
      requireValid(
        typeof row.cancellationReason === 'string' &&
          row.cancellationReason.length <= 500,
      )
    }
    if (row.scopeSnapshot !== undefined) {
      const snap = row.scopeSnapshot
      requireValid(
        snap &&
          date(snap.capturedAt) &&
          oneOf(snap.sourceKind, ['complaint', 'cluster']) &&
          text(snap.sourceId) &&
          Array.isArray(snap.complaintIds) &&
          Array.isArray(snap.indicatorIds),
      )
    }
    if (row.executionRun !== undefined) {
      const run = row.executionRun
      requireValid(
        run &&
          text(run.runId) &&
          text(run.workflowVersion) &&
          officers.has(run.initiatedBy) &&
          oneOf(run.scenario, [
            'normal',
            'ai-unavailable',
            'ai-timeout',
            'recoverable-failure',
            'terminal-failure',
            'insufficient-source',
          ]) &&
          date(run.startedAt) &&
          date(run.lastTransitionAt) &&
          (run.completedAt === null || date(run.completedAt)) &&
          (run.currentAgent === null || oneOf(run.currentAgent, agentNames)) &&
          typeof run.fastMode === 'boolean' &&
          (run.cancelledBy === undefined || officers.has(run.cancelledBy)) &&
          (run.terminalOutcome === undefined ||
            oneOf(run.terminalOutcome, [
              'queued',
              'running',
              'completed',
              'partial',
              'failed',
              'cancelled',
            ])),
      )
    }
  }
  const terminal = (id: string) =>
    d.investigations.some(
      (row) =>
        row.id === id &&
        (row.status === 'completed' ||
          row.status === 'partial' ||
          // Phase 4.13 persists risk/evidence atomically as those agents finish inside an active run.
          (row.status === 'running' && Boolean(row.executionRun)) ||
          (row.status === 'cancelled' && Boolean(row.executionRun))),
    )
  unique(d.executions.map((row) => row.investigationId + ':' + row.agent))
  for (const row of d.executions) {
    const parent = d.investigations.find(
      (item) => item.id === row.investigationId,
    )
    requireValid(
      parent &&
        parent.status !== 'queued' &&
        (row.status !== 'running' || parent.status === 'running') &&
        oneOf(row.agent, agentNames) &&
        oneOf(row.status, [
          'waiting',
          'running',
          'completed',
          'failed',
          'timeout',
          'cancelled',
          'skipped',
        ]) &&
        date(row.startedAt) &&
        Number.isInteger(row.attempts) &&
        row.attempts >= 0 &&
        (row.elapsedMs === null ||
          (Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0)) &&
        (row.completedAt === undefined ||
          row.completedAt === null ||
          date(row.completedAt)) &&
        (row.executionMode === undefined ||
          oneOf(row.executionMode, ['deterministic', 'mock', 'fallback'])) &&
        (row.inputCount === undefined ||
          (Number.isInteger(row.inputCount) && row.inputCount >= 0)) &&
        (row.warnings === undefined ||
          (Array.isArray(row.warnings) &&
            row.warnings.every((w) => typeof w === 'string'))),
    )
  }
  for (const row of d.evidence) {
    requireValid(
      terminal(row.investigationId) &&
        contents.has(row.contentReference) &&
        /^[a-f0-9]{64}$/.test(row.sha256) &&
        Number.isSafeInteger(row.bytes) &&
        row.bytes >= 0 &&
        date(row.collectedAt) &&
        oneOf(row.integrity, ['unchecked', 'verified', 'modified']),
    )
    validateEvidenceExtensions(row, () => {
      throw new ServiceError('validation')
    })
  }
  const findingCase = new Map<string, string>()
  for (const row of d.findings) {
    const execution = d.executions.find((item) => item.id === row.executionId)
    requireValid(
      execution &&
        row.source === 'synthetic' &&
        Array.isArray(row.evidenceIds) &&
        row.evidenceIds.every(
          (id) =>
            evidence.has(id) &&
            d.evidence.some(
              (item) =>
                item.id === id &&
                item.investigationId === execution.investigationId,
            ),
        ),
    )
    findingCase.set(row.id, execution.investigationId)
  }
  for (const row of d.risk) {
    requireValid(
      terminal(row.investigationId) &&
        date(row.createdAt) &&
        Number.isFinite(row.score) &&
        row.score >= 0 &&
        row.score <= 100 &&
        row.level === riskLevel(row.score) &&
        Array.isArray(row.flags) &&
        row.flags.every(
          (flag) =>
            flag &&
            findingCase.get(flag.findingId) === row.investigationId &&
            text(flag.reason) &&
            Number.isFinite(flag.points) &&
            flag.points >= 0,
        ),
    )
    validateRiskExtensions(row, () => {
      throw new ServiceError('validation')
    })
  }
  for (const row of d.reviews)
    requireValid(
      terminal(row.investigationId) &&
        officers.has(row.reviewerId) &&
        date(row.createdAt) &&
        oneOf(row.decision, ['approved', 'returned', 'rejected']) &&
        d.investigations.find((item) => item.id === row.investigationId)
          ?.investigatorId !== row.reviewerId,
    )
  for (const row of d.reports)
    requireValid(
      terminal(row.investigationId) &&
        date(row.createdAt) &&
        (row.reviewId === null
          ? row.classification === 'preliminary'
          : row.classification === 'officer-reviewed' &&
            d.reviews.some(
              (item) =>
                item.id === row.reviewId &&
                item.investigationId === row.investigationId,
            )),
    )
  for (const row of d.notifications)
    requireValid(
      typeof row.read === 'boolean' &&
        (row.recipientId === undefined || officers.has(row.recipientId)) &&
        (row.readBy === undefined ||
          (Array.isArray(row.readBy) &&
            row.readBy.every((id) => officers.has(id)) &&
            new Set(row.readBy).size === row.readBy.length)) &&
        date(row.createdAt) &&
        oneOf(row.label, [
          'sampleComplaint',
          'sampleCluster',
          'sampleReport',
          'executionCompleted',
          'executionPartial',
          'executionFailed',
          'executionCancelled',
          'reviewSubmitted',
          'reviewApproved',
          'reviewReturned',
          'reviewRejected',
        ]) &&
        (row.resource?.kind === 'complaint'
          ? complaints.has(row.resource.id)
          : row.resource?.kind === 'cluster'
            ? clusters.has(row.resource.id)
            : row.resource?.kind === 'report'
              ? reports.has(row.resource.id)
              : row.resource?.kind === 'investigation' &&
                cases.has(row.resource.id)),
    )
  for (const row of d.audit)
    requireValid(
      date(row.createdAt) &&
        (row.actorId === null
          ? row.actorRole === null
          : officers.has(row.actorId) &&
            oneOf(row.actorRole, [
              'administrator',
              'investigator',
              'reviewer',
              'analyst',
            ])) &&
        (row.resourceId === null || text(row.resourceId)) &&
        oneOf(row.outcome, ['success', 'failed', 'denied']),
    )
  for (const row of d.system)
    requireValid(
      row.simulated === true && oneOf(row.status, ['available', 'unavailable']),
    )
  if (d.specialistResults !== undefined) {
    validateSpecialistResults(d.specialistResults, d, () => {
      throw new ServiceError('validation')
    })
  }
  requireValid(cases.size === d.investigations.length)
}
