import * as D from '../../types/domain/models'
import {
  ServiceError,
  type Actor,
  type ComplaintInput,
  type OfficerInput,
  type Page,
  type Query,
  type ReadService,
  type Services,
} from '../contracts/service'
import { databaseInfo, read, reset, transact, validateConfig } from './database'
import { readSession, remaining } from './session'
import { demoAccounts, verifyDemo } from './authentication'
import { allows } from './permissions'
import { simulate } from './scenarios'
import { sha256 } from './digest'
import { buildDashboardSummary } from './dashboard'
import {
  COMPLAINT_LIMITS,
  isValidIsoOrDateInput,
  normalizeDistrict,
  validateComplaintFields,
} from './complaintValidation'
import { extractIndicatorsDeterministic } from './extraction'
import {
  buildClusterRelationships,
  computeCorrelationComponents,
  isHighFrequencyIndicator,
  reconcileClusters,
} from './correlation'
import {
  buildScopeSnapshot,
  isActiveInvestigationStatus,
  sameInvestigationScope,
  validateInvestigationConfig,
} from './investigationValidation'
import {
  cancelAllActiveTimers,
  cancelExecution,
  recoverActiveExecutions,
  startExecution,
} from './executionCoordinator'
import {
  assertCanChangeActiveStatus,
  assertCanChangeRole,
  isLastActiveAdministrator,
} from './officers/accountPolicy'
import { derivePasswordCredential } from './officers/credentials'
import {
  toPublicOfficer,
  validateDisplayName,
  validateOfficerRole,
  validatePassword,
  validateUsername,
} from './officers/validation'
import { getRolePermissions } from './permissions'
import { collectSystemDiagnostics } from './system/diagnostics'
import {
  resolveExecutionScenario,
  WORKFLOW_AGENTS,
} from './workflowDefinition'
import {
  BACKEND_RISK_THRESHOLDS,
  BACKEND_RISK_WEIGHTS,
  RISK_POLICY_VERSION,
} from './risk/configuration'
import { EVIDENCE_LIMITS } from './artifacts/artifactBuilder'
import { verifyEvidenceBytes } from './artifacts/integrity'
import { safeDownloadFileName } from './artifacts/serialization'
import {
  canOfficerDecideReview,
  canOfficerSubmitReview,
  isInvestigationReviewEligible,
  latestReviewForInvestigation,
  resolveReviewState,
} from './reviews/eligibility'
import { buildReportSnapshot } from './reports/reportBuilder'

const now = () => new Date().toISOString()
const id = () => crypto.randomUUID()
function find<T extends { id: D.Id }>(rows: T[], resource: D.Id): T {
  const found = rows.find((row) => row.id === resource)
  if (!found) throw new ServiceError('not_found', undefined, resource)
  return found
}
function paginate<T extends { id: D.Id }>(
  rows: T[],
  query: Query<T> = {},
): Page<T> {
  const { offset = 0, limit = 50, filter, sort, search = '' } = query
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    (sort && sort.direction !== 'asc' && sort.direction !== 'desc')
  )
    throw new ServiceError('bad_request')
  const needle = search.trim().toLowerCase()
  const items = rows.filter(
    (row) =>
      (!filter ||
        (Object.keys(filter) as (keyof T)[]).every(
          (key) => row[key] === filter[key],
        )) &&
      (!needle ||
        Object.values(row).some(
          (value) =>
            typeof value === 'string' && value.toLowerCase().includes(needle),
        )),
  )
  if (sort)
    items.sort((a, b) => {
      const left = a[sort.field],
        right = b[sort.field]
      const order =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left ?? '').localeCompare(String(right ?? ''))
      return (
        order * (sort.direction === 'asc' ? 1 : -1) || a.id.localeCompare(b.id)
      )
    })
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    offset,
    limit,
  }
}
async function readOperation<T>(
  kind: 'read' | 'detail' | 'ai',
  action: (db: D.Db, config: D.MockConfig, officer: D.Officer) => T,
  permission: D.Permission = 'read',
): Promise<T> {
  const officerId = await read((db) => currentOfficer(db, permission).id, true)
  await simulate(await read((_, config) => config), kind)
  return read((db, config) => {
    const officer = identify(db, { officerId }, permission)
    return action(db, config, officer)
  }, true)
}
function repository<T extends { id: D.Id }>(
  select: (db: D.Db, officer: D.Officer) => T[],
  permission: D.Permission = 'read',
): ReadService<T> {
  return {
    list: (query) =>
      readOperation(
        'read',
        (db, _, officer) => paginate(select(db, officer), query),
        permission,
      ),
    get: (key) =>
      readOperation(
        'detail',
        (db, _, officer) => find(select(db, officer), key),
        permission,
      ),
  }
}
function currentOfficer(db: D.Db, permission: D.Permission = 'read') {
  const session = readSession()
  if (!session || session === 'invalid' || remaining(session) <= 0)
    throw new ServiceError('unauthorised')
  const officer = db.officers.find(
    (row) => row.id === session.officerId && row.active,
  )
  if (!officer) throw new ServiceError('unauthorised')
  if ((officer.sessionVersion ?? 0) !== (session.accountVersion ?? 0))
    throw new ServiceError('unauthorised')
  if (!allows(officer.role, permission)) throw new ServiceError('forbidden')
  return toPublicOfficer(officer)
}

function identify(db: D.Db, actor: Actor, permission: D.Permission) {
  const officer = currentOfficer(db)
  if (officer.id !== actor?.officerId || !allows(officer.role, permission))
    throw new ServiceError('forbidden')
  return officer
}

function log(
  db: D.Db,
  actor: D.Officer | undefined,
  action: string,
  resourceType: string,
  resourceId: D.Id | null,
  outcome: D.AuditEvent['outcome'],
  safeDescription?: string,
) {
  db.audit.push({
    id: id(),
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
    action,
    resourceType,
    resourceId,
    outcome,
    description:
      safeDescription ??
      (outcome === 'success'
        ? 'Mock operation completed.'
        : 'Mock operation rejected.'),
    createdAt: now(),
  })
}
function knownError(error: unknown) {
  return error instanceof ServiceError ? error : new ServiceError('internal')
}
async function mutate<T extends { id: D.Id } | void>(
  actor: Actor,
  permission: D.Permission,
  action: string,
  type: string,
  resource: D.Id | null,
  change: (db: D.Db, officer: D.Officer) => T,
): Promise<T> {
  try {
    await simulate(
      await read((db, config) => {
        identify(db, actor, permission)
        return config
      }, true),
      'write',
    )
    return await transact((db) => {
      const officer = identify(db, actor, permission)
      const result = change(db, officer)
      log(db, officer, action, type, resource ?? result?.id ?? null, 'success')
      return result
    })
  } catch (error) {
    const failure = knownError(error)
    try {
      await transact((db) =>
        log(
          db,
          db.officers.find((row) => {
            const session = readSession()
            return (
              session &&
              session !== 'invalid' &&
              remaining(session) > 0 &&
              row.id === session.officerId
            )
          }),
          action,
          type,
          resource,
          failure.status === 403 ? 'denied' : 'failed',
        ),
      )
    } catch {
      /* Storage errors cannot be recorded reliably in the affected store. */
    }
    throw failure
  }
}
function complaint(input: ComplaintInput): ComplaintInput {
  const fields = validateComplaintFields(input)
  if (Object.keys(fields).length) throw new ServiceError('validation', fields)
  return {
    reference: input.reference.trim(),
    description: input.description,
    district: normalizeDistrict(input.district) ?? input.district.trim(),
    category: input.category,
    source: input.source,
    language: input.language,
  }
}
function complaintEditLock(
  db: D.Db,
  complaintId: D.Id,
): D.ComplaintEditLockReason {
  const directInvestigations = db.investigations.filter(
    (row) =>
      row.scope.kind === 'complaint' && row.scope.complaintId === complaintId,
  )
  const clusterIds = new Set(
    db.clusters
      .filter((cluster) => cluster.complaintIds.includes(complaintId))
      .map((cluster) => cluster.id),
  )
  const relatedInvestigations = [
    ...directInvestigations,
    ...db.investigations.filter(
      (row) => row.scope.kind === 'cluster' && clusterIds.has(row.scope.clusterId),
    ),
  ]
  const terminal = relatedInvestigations.filter(
    (row) => row.status === 'completed' || row.status === 'partial',
  )
  if (terminal.length > 0) {
    const terminalIds = new Set(terminal.map((row) => row.id))
    const hasReviewOrVerifiedEvidence =
      db.reviews.some((row) => terminalIds.has(row.investigationId)) ||
      db.evidence.some(
        (row) =>
          terminalIds.has(row.investigationId) && row.integrity === 'verified',
      )
    if (hasReviewOrVerifiedEvidence) return 'reviewed_evidence'
    return 'completed_investigation'
  }
  const hasOccurrences = db.occurrences.some(
    (row) => row.complaintId === complaintId,
  )
  if (hasOccurrences || relatedInvestigations.length > 0) {
    return 'linked_records'
  }
  return null
}
function duplicateReference(db: D.Db, reference: string, except?: string) {
  if (
    db.complaints.some(
      (row) =>
        row.reference.toLowerCase() === reference.toLowerCase() &&
        row.id !== except,
    )
  ) {
    throw new ServiceError('conflict', { reference: 'duplicate' }, except)
  }
}
function officerInput(input: OfficerInput): {
  username: string
  name: string
  role: D.OfficerRole
  active: boolean
} {
  if (typeof input.active !== 'boolean') {
    throw new ServiceError('validation', { active: 'invalid' })
  }
  return {
    username: validateUsername(input.username),
    name: validateDisplayName(input.name),
    role: validateOfficerRole(input.role),
    active: input.active,
  }
}
function availableResults(record: D.Investigation) {
  return record.status === 'completed' || record.status === 'partial'
}
function evidenceInput(db: D.Db, key: D.Id) {
  const record = find(db.evidence, key)
  return { record, text: find(db.contents, record.contentReference).text }
}
async function integrity(record: D.EvidenceRecord, text: string) {
  const computedSha256 = await sha256(text)
  return {
    evidenceId: record.id,
    computedSha256,
    intact:
      computedSha256 === record.sha256 &&
      new TextEncoder().encode(text).length === record.bytes,
  }
}
function indicator(db: D.Db, key: D.Id, type: D.IndicatorType) {
  const item = find(db.indicators, key)
  if (item.type !== type) throw new ServiceError('validation')
  return item.normalized
}

function visibleNotification(notice: D.Notification, officer: D.Officer) {
  return (
    (!notice.recipientId || notice.recipientId === officer.id) &&
    allows(officer.role, 'read')
  )
}
function markRead(notice: D.Notification, officerId: D.Id) {
  if (!notice.read && !notice.readBy?.includes(officerId))
    notice.readBy = [...(notice.readBy ?? []), officerId]
}

function buildIndicatorOverview(
  db: D.Db,
  indicator: D.DigitalIndicator,
  occByIndicator: Map<string, D.IndicatorOccurrence[]>,
  complaintMap: Map<string, D.Complaint>,
  clusterIdsByIndicator: Map<string, string[]>,
): D.IndicatorOverviewItem {
  const occs = occByIndicator.get(indicator.id) ?? []
  const distinctComplaints = new Set<string>()
  const districts = new Set<string>()
  const references: string[] = []
  let firstSeenAt: string | null = null
  let lastSeenAt: string | null = null

  for (const occ of occs) {
    if (!firstSeenAt || occ.createdAt.localeCompare(firstSeenAt) < 0) {
      firstSeenAt = occ.createdAt
    }
    if (!lastSeenAt || occ.createdAt.localeCompare(lastSeenAt) > 0) {
      lastSeenAt = occ.createdAt
    }
    if (!distinctComplaints.has(occ.complaintId)) {
      distinctComplaints.add(occ.complaintId)
      const c = complaintMap.get(occ.complaintId)
      if (c) {
        districts.add(c.district)
        references.push(c.reference)
      }
    }
  }
  const complaintCount = distinctComplaints.size
  return {
    indicator,
    complaintCount,
    occurrenceCount: occs.length,
    firstSeenAt,
    lastSeenAt,
    districts: Array.from(districts).sort((a, b) => a.localeCompare(b)),
    complaintReferences: references.sort((a, b) => a.localeCompare(b)),
    clusterIds: clusterIdsByIndicator.get(indicator.id) ?? [],
    isShared: complaintCount >= 2,
    isHighFrequency: isHighFrequencyIndicator(
      complaintCount,
      db.complaints.length,
    ),
  }
}

function buildClusterOverview(
  db: D.Db,
  cluster: D.CorrelationCluster,
  complaintMap: Map<string, D.Complaint>,
  indicatorMap: Map<string, D.DigitalIndicator>,
  occByIndicator: Map<string, D.IndicatorOccurrence[]>,
): D.ClusterOverviewItem {
  const typeCounts = new Map<string, number>()
  const districts = new Set<string>()
  let firstSeenAt: string | null = null
  let lastSeenAt: string | null = null
  let hasHighFrequencyIndicator = false

  for (const cid of cluster.complaintIds) {
    const c = complaintMap.get(cid)
    if (!c) continue
    districts.add(c.district)
    if (!firstSeenAt || c.createdAt.localeCompare(firstSeenAt) < 0) {
      firstSeenAt = c.createdAt
    }
    if (!lastSeenAt || c.createdAt.localeCompare(lastSeenAt) > 0) {
      lastSeenAt = c.createdAt
    }
  }

  for (const indId of cluster.indicatorIds) {
    const ind = indicatorMap.get(indId)
    if (ind) {
      typeCounts.set(ind.type, (typeCounts.get(ind.type) ?? 0) + 1)
    }
    const uniqueCount = new Set(
      (occByIndicator.get(indId) ?? []).map((o) => o.complaintId),
    ).size
    if (isHighFrequencyIndicator(uniqueCount, db.complaints.length)) {
      hasHighFrequencyIndicator = true
    }
  }

  const linkedInvs = db.investigations.filter(
    (inv) =>
      inv.scope.kind === 'cluster' && inv.scope.clusterId === cluster.id,
  )
  const statuses = Array.from(new Set(linkedInvs.map((inv) => inv.status)))

  return {
    cluster,
    complaintCount: cluster.complaintIds.length,
    sharedIndicatorCount: cluster.indicatorIds.length,
    indicatorTypeCounts: Object.fromEntries(typeCounts),
    districts: Array.from(districts).sort((a, b) => a.localeCompare(b)),
    firstSeenAt,
    lastSeenAt,
    linkedInvestigationCount: linkedInvs.length,
    investigationStatuses: statuses,
    hasHighFrequencyIndicator,
    isPreservedInvestigated: linkedInvs.length > 0,
  }
}

function buildInvestigationOverview(
  inv: D.Investigation,
  officer: D.Officer,
  officerMap: Map<string, D.Officer>,
  complaintMap: Map<string, D.Complaint>,
  riskMap: Map<string, D.RiskAssessment>,
  reviewMap: Map<string, D.OfficerReview>,
  reportSet: Set<string>,
  execMap: Map<string, D.AgentExecution[]>,
  evidenceCountMap: Map<string, number>,
): D.InvestigationOverviewItem {
  const execs = execMap.get(inv.id) ?? []
  const risk = riskMap.get(inv.id)
  const review = reviewMap.get(inv.id)
  const owner = officerMap.get(inv.investigatorId)
  const sourceReference =
    inv.scope.kind === 'complaint'
      ? complaintMap.get(inv.scope.complaintId)?.reference ??
        inv.scope.complaintId
      : inv.scope.clusterId
  const canCancel =
    allows(officer.role, 'investigate') &&
    isActiveInvestigationStatus(inv.status) &&
    (inv.investigatorId === officer.id || allows(officer.role, 'administer'))

  return {
    investigation: inv,
    sourceReference,
    ownerName: owner?.name ?? inv.investigatorId,
    completedAgents: execs.filter((item) => item.status === 'completed').length,
    totalAgents: execs.length,
    riskLevel: risk?.level ?? null,
    riskScore: risk?.score ?? null,
    evidenceCount: evidenceCountMap.get(inv.id) ?? 0,
    reviewDecision: review?.decision ?? null,
    hasReport: reportSet.has(inv.id),
    canCancel,
  }
}

export const mockServices: Services = {
  authentication: {
    current: () => read((db) => currentOfficer(db), true),
    demoAccounts,
    async record(event, route) {
      const record = readSession()
      const officerId =
        record && record !== 'invalid' ? record.officerId : undefined
      await transact((db) =>
        log(
          db,
          db.officers.find((row) => row.id === officerId),
          event,
          'authentication',
          event === 'route-denied' &&
            route &&
            /^\/[a-z0-9/-]{1,55}$/.test(route)
            ? route
            : null,
          event === 'route-denied'
            ? 'denied'
            : event === 'invalid-session'
              ? 'failed'
              : 'success',
        ),
      )
    },
    async verify(username, password, recovery = false) {
      let session: D.AuthenticationSession
      try {
        if (!recovery) await simulate(await read((_, config) => config), 'auth')
        const candidateOfficers = await read((db) => db.officers, true)
        session = await verifyDemo(
          { officers: candidateOfficers } as D.Db,
          username,
          password,
        )
        if (recovery && !allows(session.officer.role, 'administer'))
          throw new ServiceError('forbidden')
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              failure.code === 'disabled'
                ? db.officers.find((row) => row.id === failure.resource)
                : undefined,
              failure.code === 'disabled' ? 'login-disabled' : 'login-failed',
              'authentication',
              null,
              failure.status === 403 ? 'denied' : 'failed',
            ),
          )
        } catch {
          /* The original failure is more relevant. */
        }
        throw failure
      }
      await transact((db) =>
        log(
          db,
          session.officer,
          recovery ? 'login-recovery' : 'login',
          'authentication',
          null,
          'success',
        ),
      )
      return session
    },
  },
  officers: {
    ...repository((db) => db.officers.map(toPublicOfficer), 'administer'),
    detail: (key, actor) =>
      readOperation(
        'detail',
        (db) => {
          identify(db, actor, 'administer')
          const target = find(db.officers, key)
          const scopeLabel = (inv: D.Investigation) =>
            inv.scope.kind === 'complaint'
              ? (db.complaints.find(
                  (c) =>
                    c.id ===
                    (inv.scope.kind === 'complaint'
                      ? inv.scope.complaintId
                      : ''),
                )?.reference ?? inv.scope.complaintId)
              : inv.scope.clusterId
          const logins = db.audit
            .filter(
              (ev) =>
                ev.actorId === target.id &&
                ev.resourceType === 'authentication' &&
                (ev.action === 'login' || ev.action === 'login-recovery') &&
                ev.outcome === 'success',
            )
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          const investigations = db.investigations
            .filter((inv) => inv.investigatorId === target.id)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((inv) => ({
              id: inv.id,
              sourceReference: scopeLabel(inv),
              status: inv.status,
              createdAt: inv.createdAt,
              updatedAt: inv.updatedAt,
            }))
          const reviews = db.reviews
            .filter((rev) => rev.reviewerId === target.id)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((rev) => ({
              id: rev.id,
              investigationId: rev.investigationId,
              decision: rev.decision,
              createdAt: rev.createdAt,
            }))
          const auditEvents = db.audit
            .filter(
              (ev) =>
                ev.actorId === target.id ||
                (ev.resourceType === 'officer' && ev.resourceId === target.id),
            )
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 50)
          return {
            officer: toPublicOfficer(target),
            lastRecordedLoginAt: logins[0]?.createdAt ?? null,
            loginCount: logins.length,
            isProtectedLastAdmin: isLastActiveAdministrator(db.officers, target),
            investigations,
            reviews,
            auditEvents,
            permissions: getRolePermissions(target.role),
          }
        },
        'administer',
      ),
    create: async (input, actor) => {
      const data = officerInput(input)
      const derived =
        input.password !== undefined && input.password !== ''
          ? await derivePasswordCredential(
              validatePassword(input.password, input.confirmPassword),
            )
          : undefined
      return mutate(actor, 'administer', 'create', 'officer', null, (db) => {
        if (
          db.officers.some(
            (row) => row.username.toLowerCase() === data.username,
          )
        ) {
          throw new ServiceError('conflict', { username: 'duplicate' })
        }
        const timestamp = now()
        const item: D.Officer = {
          id: 'OFF-' + id().slice(0, 8).toUpperCase(),
          username: data.username,
          name: data.name,
          role: data.role,
          active: data.active,
          createdAt: timestamp,
          updatedAt: timestamp,
          sessionVersion: 0,
          ...(derived ?? {}),
        }
        db.officers.push(item)
        return toPublicOfficer(item)
      })
    },
    update: (key, input, actor) =>
      mutate(actor, 'administer', 'update-profile', 'officer', key, (db) => {
        const username = validateUsername(input.username)
        const name = validateDisplayName(input.name)
        const row = find(db.officers, key)
        if (
          db.officers.some(
            (other) =>
              other.id !== key && other.username.toLowerCase() === username,
          )
        ) {
          throw new ServiceError('conflict', { username: 'duplicate' })
        }
        row.username = username
        row.name = name
        row.updatedAt = now()
        return toPublicOfficer(row)
      }),
    changeRole: (key, role, actor) =>
      mutate(actor, 'administer', 'change-role', 'officer', key, (db, current) => {
        const validRole = validateOfficerRole(role)
        const row = find(db.officers, key)
        assertCanChangeRole(db.officers, row, validRole, current.id)
        if (row.role === validRole) return toPublicOfficer(row)
        row.role = validRole
        row.updatedAt = now()
        row.sessionVersion = (row.sessionVersion ?? 0) + 1
        return toPublicOfficer(row)
      }),
    resetPassword: async (key, password, confirmPassword, actor) => {
      const validated = validatePassword(password, confirmPassword)
      const derived = await derivePasswordCredential(validated)
      return mutate(
        actor,
        'administer',
        'reset-password',
        'officer',
        key,
        (db) => {
          const row = find(db.officers, key)
          row.credentialScheme = derived.credentialScheme
          row.credentialSalt = derived.credentialSalt
          row.credentialIterations = derived.credentialIterations
          row.credentialHash = derived.credentialHash
          row.credentialUpdatedAt = derived.credentialUpdatedAt
          row.updatedAt = now()
          row.sessionVersion = (row.sessionVersion ?? 0) + 1
          return toPublicOfficer(row)
        },
      )
    },
    setActive: (key, active, actor) =>
      mutate(actor, 'administer', 'set-active', 'officer', key, (db, current) => {
        if (typeof active !== 'boolean') throw new ServiceError('validation')
        const row = find(db.officers, key)
        assertCanChangeActiveStatus(db.officers, row, active, current.id)
        if (row.active !== active) {
          row.active = active
          row.updatedAt = now()
          if (!active) {
            row.sessionVersion = (row.sessionVersion ?? 0) + 1
          }
        }
        return toPublicOfficer(row)
      }),
  },
  complaints: {
    ...repository((db) => db.complaints),
    overview: () =>
      readOperation('read', (db) => {
        const occCount = new Map<string, number>()
        for (const occ of db.occurrences) {
          occCount.set(occ.complaintId, (occCount.get(occ.complaintId) ?? 0) + 1)
        }
        const invCount = new Map<string, number>()
        for (const inv of db.investigations) {
          if (inv.scope.kind === 'complaint') {
            invCount.set(
              inv.scope.complaintId,
              (invCount.get(inv.scope.complaintId) ?? 0) + 1,
            )
          }
        }
        const clusterCount = new Map<string, number>()
        for (const cluster of db.clusters) {
          for (const cid of cluster.complaintIds) {
            clusterCount.set(cid, (clusterCount.get(cid) ?? 0) + 1)
          }
        }
        return db.complaints.map((complaint) => ({
          complaint,
          indicatorCount: occCount.get(complaint.id) ?? 0,
          investigationCount: invCount.get(complaint.id) ?? 0,
          clusterCount: clusterCount.get(complaint.id) ?? 0,
        }))
      }),
    detail: (key) =>
      readOperation('detail', (db, _, officer) => {
        const record = find(db.complaints, key)
        const indicatorById = new Map(db.indicators.map((item) => [item.id, item]))
        const occByIndicator = new Map<
          string,
          { total: number; complaints: Set<string> }
        >()
        for (const occ of db.occurrences) {
          const entry = occByIndicator.get(occ.indicatorId) ?? {
            total: 0,
            complaints: new Set<string>(),
          }
          entry.total++
          entry.complaints.add(occ.complaintId)
          occByIndicator.set(occ.indicatorId, entry)
        }
        const indicators: D.IndicatorOccurrenceWithMeta[] = db.occurrences
          .filter((occ) => occ.complaintId === key)
          .map((occurrence) => {
            const indicator = indicatorById.get(occurrence.indicatorId)
            if (!indicator) return null
            const stats = occByIndicator.get(occurrence.indicatorId)
            return {
              occurrence,
              indicator,
              totalOccurrences: stats?.total ?? 1,
              complaintCount: stats?.complaints.size ?? 1,
            }
          })
          .filter((item): item is D.IndicatorOccurrenceWithMeta => item !== null)
        const clusters = db.clusters.filter((cluster) =>
          cluster.complaintIds.includes(key),
        )
        const clusterIds = new Set(clusters.map((cluster) => cluster.id))
        const investigations = db.investigations
          .filter(
            (inv) =>
              (inv.scope.kind === 'complaint' && inv.scope.complaintId === key) ||
              (inv.scope.kind === 'cluster' && clusterIds.has(inv.scope.clusterId)),
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        const invIds = new Set(investigations.map((inv) => inv.id))
        const evidence = db.evidence.filter((ev) => invIds.has(ev.investigationId))
        const isAdmin = allows(officer.role, 'administer')
        const activity = db.audit
          .filter(
            (row) =>
              row.resourceType === 'complaint' &&
              row.resourceId === key &&
              (isAdmin || row.outcome === 'success'),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        const editBlockedReason = complaintEditLock(db, key)
        const narrativeLocked =
          db.occurrences.some((occ) => occ.complaintId === key) ||
          investigations.length > 0
        return {
          complaint: record,
          indicators,
          clusters,
          investigations,
          evidence,
          activity,
          narrativeLocked,
          editBlockedReason,
        }
      }),
    create: (input, actor) =>
      mutate(actor, 'investigate', 'create', 'complaint', null, (db) => {
        const data = complaint(input)
        duplicateReference(db, data.reference)
        const item: D.Complaint = {
          ...data,
          id: 'C-' + id().slice(0, 8).toUpperCase(),
          status: 'pending',
          createdAt: now(),
        }
        db.complaints.push(item)
        return item
      }),
    update: (key, input, actor) =>
      mutate(actor, 'investigate', 'update', 'complaint', key, (db) => {
        const record = find(db.complaints, key)
        const lockReason = complaintEditLock(db, key)
        if (
          lockReason === 'reviewed_evidence' ||
          lockReason === 'completed_investigation'
        ) {
          throw new ServiceError('conflict', { status: lockReason }, key)
        }
        const data = complaint(input)
        duplicateReference(db, data.reference, key)
        if (
          record.description !== data.description &&
          (db.occurrences.some((row) => row.complaintId === key) ||
            db.investigations.some(
              (row) =>
                row.scope.kind === 'complaint' && row.scope.complaintId === key,
            ))
        ) {
          throw new ServiceError('conflict', { description: 'locked' }, key)
        }
        Object.assign(record, data)
        return record
      }),
    bulkImport: async (rows, mode, actor) => {
      try {
        await simulate(
          await read((db, config) => {
            identify(db, actor, 'investigate')
            return config
          }, true),
          'write',
        )
        if (
          !Array.isArray(rows) ||
          rows.length === 0 ||
          rows.length > COMPLAINT_LIMITS.maxImportRows ||
          (mode !== 'valid_only' && mode !== 'strict')
        ) {
          throw new ServiceError('validation')
        }
        return await transact((db) => {
          const officer = identify(db, actor, 'investigate')
          const existingRefs = new Set(
            db.complaints.map((item) => item.reference.toLowerCase()),
          )
          const batchRefs = new Set<string>()
          const accepted: D.Complaint[] = []
          const results: D.BulkImportRowResult[] = []
          let duplicateCount = 0
          let invalidCount = 0

          for (const row of rows) {
            const ref =
              typeof row.reference === 'string' ? row.reference.trim() : ''
            const fields = validateComplaintFields({
              reference: ref,
              description: row.description,
              district: row.district,
              category: row.category,
              source: row.source,
              language: row.language,
              createdAt: row.createdAt,
            })
            if (Object.keys(fields).length > 0) {
              invalidCount++
              results.push({
                rowNumber: row.rowNumber,
                reference: ref,
                outcome: 'invalid',
                reason: Object.entries(fields)
                  .map(([field, code]) => `${field}:${code}`)
                  .join(', '),
              })
              continue
            }
            const refLower = ref.toLowerCase()
            if (existingRefs.has(refLower) || batchRefs.has(refLower)) {
              duplicateCount++
              results.push({
                rowNumber: row.rowNumber,
                reference: ref,
                outcome: 'duplicate',
                reason: existingRefs.has(refLower)
                  ? 'reference:duplicate_existing'
                  : 'reference:duplicate_batch',
              })
              continue
            }
            batchRefs.add(refLower)
            const normalizedDate = row.createdAt
              ? isValidIsoOrDateInput(row.createdAt)
              : null
            const created: D.Complaint = {
              id: 'C-' + id().slice(0, 8).toUpperCase(),
              reference: ref,
              description: row.description,
              district: normalizeDistrict(row.district) ?? row.district.trim(),
              category: row.category,
              source: row.source,
              language: row.language,
              status: 'pending',
              createdAt: normalizedDate ?? now(),
            }
            accepted.push(created)
            results.push({
              rowNumber: row.rowNumber,
              reference: ref,
              outcome: 'imported',
            })
          }

          const completedAt = now()
          if (mode === 'strict' && (duplicateCount > 0 || invalidCount > 0)) {
            log(
              db,
              officer,
              'bulk-import',
              'complaint',
              null,
              'failed',
              `Strict import rejected (${rows.length} rows; ${invalidCount} invalid, ${duplicateCount} duplicate).`,
            )
            return {
              mode,
              totalProcessed: rows.length,
              importedCount: 0,
              duplicateCount,
              invalidCount,
              skippedCount: duplicateCount + invalidCount,
              completedAt,
              persisted: false,
              outcome: 'rejected' as const,
              rows: results.map((item) =>
                item.outcome === 'imported'
                  ? { ...item, outcome: 'invalid' as const, reason: 'batch:strict_rejected' }
                  : item,
              ),
              importedIds: [],
            }
          }

          for (const item of accepted) {
            db.complaints.push(item)
          }
          log(
            db,
            officer,
            'bulk-import',
            'complaint',
            null,
            accepted.length > 0 ? 'success' : 'failed',
            `Imported ${accepted.length} of ${rows.length} records (${duplicateCount} duplicate, ${invalidCount} invalid).`,
          )
          return {
            mode,
            totalProcessed: rows.length,
            importedCount: accepted.length,
            duplicateCount,
            invalidCount,
            skippedCount: duplicateCount + invalidCount,
            completedAt,
            persisted: accepted.length > 0,
            outcome:
              accepted.length === 0
                ? ('failed' as const)
                : duplicateCount > 0 || invalidCount > 0
                  ? ('partial' as const)
                  : ('completed' as const),
            rows: results,
            importedIds: accepted.map((item) => item.id),
          }
        })
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              db.officers.find((row) => {
                const session = readSession()
                return (
                  session &&
                  session !== 'invalid' &&
                  remaining(session) > 0 &&
                  row.id === session.officerId
                )
              }),
              'bulk-import',
              'complaint',
              null,
              failure.status === 403 ? 'denied' : 'failed',
              'Bulk import failed before persistence.',
            ),
          )
        } catch {
          /* Storage errors cannot be recorded reliably in the affected store. */
        }
        throw failure
      }
    },
    extract: async (key, actor) => {
      try {
        await simulate(
          await read((db, config) => {
            identify(db, actor, 'investigate')
            return config
          }, true),
          'write',
        )
        return await transact((db) => {
          const officer = identify(db, actor, 'investigate')
          const record = find(db.complaints, key)
          const candidates = extractIndicatorsDeterministic(record.description)
          const completedAt = now()
          const indicatorByKey = new Map(
            db.indicators.map((item) => [item.type + ':' + item.normalized, item]),
          )
          const existingOccurrences = new Map(
            db.occurrences
              .filter((occ) => occ.complaintId === key)
              .map((occ) => [occ.indicatorId, occ]),
          )
          let newlySaved = 0
          let duplicates = 0
          const items: D.ExtractionItem[] = []

          for (const candidate of candidates) {
            const compositeKey = candidate.type + ':' + candidate.normalized
            let canonical = indicatorByKey.get(compositeKey)
            if (!canonical) {
              canonical = {
                id: 'IND-' + id().slice(0, 8).toUpperCase(),
                type: candidate.type,
                normalized: candidate.normalized,
              }
              db.indicators.push(canonical)
              indicatorByKey.set(compositeKey, canonical)
            }
            const existingOcc = existingOccurrences.get(canonical.id)
            if (existingOcc) {
              duplicates++
              items.push({
                indicatorId: canonical.id,
                occurrenceId: existingOcc.id,
                type: canonical.type,
                value: candidate.value,
                normalized: canonical.normalized,
                context: candidate.context,
                status: 'existing',
              })
            } else {
              const occ: D.IndicatorOccurrence = {
                id: key + '-' + canonical.id,
                indicatorId: canonical.id,
                complaintId: key,
                value: candidate.value,
                createdAt: completedAt,
              }
              db.occurrences.push(occ)
              existingOccurrences.set(canonical.id, occ)
              newlySaved++
              items.push({
                indicatorId: canonical.id,
                occurrenceId: occ.id,
                type: canonical.type,
                value: candidate.value,
                normalized: canonical.normalized,
                context: candidate.context,
                status: 'created',
              })
            }
          }

          record.status = 'extracted'
          log(
            db,
            officer,
            'extract',
            'complaint',
            key,
            'success',
            `Preliminary extraction completed (${candidates.length} detected, ${newlySaved} saved, ${duplicates} existing).`,
          )
          return {
            complaintId: record.id,
            reference: record.reference,
            totalDetected: candidates.length,
            newlySaved,
            duplicates,
            status: 'extracted' as const,
            completedAt,
            preliminary: true as const,
            indicators: items,
          }
        })
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              db.officers.find((row) => {
                const session = readSession()
                return (
                  session &&
                  session !== 'invalid' &&
                  remaining(session) > 0 &&
                  row.id === session.officerId
                )
              }),
              'extract',
              'complaint',
              key,
              failure.status === 403 ? 'denied' : 'failed',
            ),
          )
        } catch {
          /* Storage errors cannot be recorded reliably in the affected store. */
        }
        throw failure
      }
    },
    remove: (key, actor) =>
      mutate(actor, 'investigate', 'delete', 'complaint', key, (db) => {
        find(db.complaints, key)
        if (
          db.occurrences.some((row) => row.complaintId === key) ||
          db.notifications.some(
            (row) =>
              row.resource.kind === 'complaint' && row.resource.id === key,
          ) ||
          db.investigations.some(
            (row) =>
              row.scope.kind === 'complaint' && row.scope.complaintId === key,
          )
        )
          throw new ServiceError('conflict', undefined, key)
        db.complaints = db.complaints.filter((row) => row.id !== key)
      }),
  },
  indicators: {
    ...repository((db) => db.indicators),
    overview: () =>
      readOperation('read', (db) => {
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const occByIndicator = new Map<string, D.IndicatorOccurrence[]>()
        for (const occ of db.occurrences) {
          const list = occByIndicator.get(occ.indicatorId) ?? []
          list.push(occ)
          occByIndicator.set(occ.indicatorId, list)
        }
        const clusterIdsByIndicator = new Map<string, string[]>()
        for (const cluster of db.clusters) {
          for (const indId of cluster.indicatorIds) {
            const list = clusterIdsByIndicator.get(indId) ?? []
            list.push(cluster.id)
            clusterIdsByIndicator.set(indId, list)
          }
        }
        return db.indicators.map((indicator) =>
          buildIndicatorOverview(
            db,
            indicator,
            occByIndicator,
            complaintMap,
            clusterIdsByIndicator,
          ),
        )
      }),
    detail: (key) =>
      readOperation('detail', (db, _, officer) => {
        const indicator = find(db.indicators, key)
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const occs = db.occurrences.filter((occ) => occ.indicatorId === key)
        const occByIndicator = new Map([[key, occs]])
        const clusters = db.clusters.filter((cluster) =>
          cluster.indicatorIds.includes(key),
        )
        const clusterIdsByIndicator = new Map([
          [key, clusters.map((cluster) => cluster.id)],
        ])
        const overview = buildIndicatorOverview(
          db,
          indicator,
          occByIndicator,
          complaintMap,
          clusterIdsByIndicator,
        )
        const linkedComplaintIds = new Set(occs.map((occ) => occ.complaintId))
        const linkedClusterIds = new Set(clusters.map((cluster) => cluster.id))
        const investigations = db.investigations
          .filter(
            (inv) =>
              (inv.scope.kind === 'complaint' &&
                linkedComplaintIds.has(inv.scope.complaintId)) ||
              (inv.scope.kind === 'cluster' &&
                linkedClusterIds.has(inv.scope.clusterId)),
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        const isAdmin = allows(officer.role, 'administer')
        const activity = db.audit
          .filter(
            (row) =>
              (row.resourceId === key ||
                (row.resourceType === 'complaint' &&
                  row.resourceId !== null &&
                  linkedComplaintIds.has(row.resourceId))) &&
              (isAdmin || row.outcome === 'success'),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 12)
        const occurrencesWithComplaint: D.IndicatorComplaintOccurrence[] = occs
          .map((occurrence) => {
            const complaint = complaintMap.get(occurrence.complaintId)
            return complaint ? { occurrence, complaint } : null
          })
          .filter((item): item is D.IndicatorComplaintOccurrence => item !== null)
          .sort((a, b) =>
            b.occurrence.createdAt.localeCompare(a.occurrence.createdAt),
          )
        return {
          overview,
          occurrences: occurrencesWithComplaint,
          clusters,
          investigations,
          activity,
        }
      }),
    occurrences: (key) =>
      readOperation('detail', (db) => {
        find(db.complaints, key)
        return db.occurrences.filter((row) => row.complaintId === key)
      }),
  },
  correlation: {
    ...repository((db) => db.clusters),
    overview: () =>
      readOperation('read', (db) => {
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const indicatorMap = new Map(db.indicators.map((i) => [i.id, i]))
        const occByIndicator = new Map<string, D.IndicatorOccurrence[]>()
        for (const occ of db.occurrences) {
          const list = occByIndicator.get(occ.indicatorId) ?? []
          list.push(occ)
          occByIndicator.set(occ.indicatorId, list)
        }
        return db.clusters
          .map((cluster) =>
            buildClusterOverview(
              db,
              cluster,
              complaintMap,
              indicatorMap,
              occByIndicator,
            ),
          )
          .sort(
            (a, b) =>
              b.complaintCount - a.complaintCount ||
              a.cluster.id.localeCompare(b.cluster.id),
          )
      }),
    detail: (key) =>
      readOperation('detail', (db, _, officer) => {
        const cluster = find(db.clusters, key)
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const indicatorMap = new Map(db.indicators.map((i) => [i.id, i]))
        const occByIndicator = new Map<string, D.IndicatorOccurrence[]>()
        for (const occ of db.occurrences) {
          const list = occByIndicator.get(occ.indicatorId) ?? []
          list.push(occ)
          occByIndicator.set(occ.indicatorId, list)
        }
        const clusterIdsByIndicator = new Map<string, string[]>()
        for (const item of db.clusters) {
          for (const indId of item.indicatorIds) {
            const list = clusterIdsByIndicator.get(indId) ?? []
            list.push(item.id)
            clusterIdsByIndicator.set(indId, list)
          }
        }
        const overview = buildClusterOverview(
          db,
          cluster,
          complaintMap,
          indicatorMap,
          occByIndicator,
        )
        const complaints = cluster.complaintIds
          .map((cid) => complaintMap.get(cid))
          .filter((item): item is D.Complaint => item !== undefined)
          .sort((a, b) => a.reference.localeCompare(b.reference))
        const indicators = cluster.indicatorIds
          .map((indId) => indicatorMap.get(indId))
          .filter((item): item is D.DigitalIndicator => item !== undefined)
          .map((ind) =>
            buildIndicatorOverview(
              db,
              ind,
              occByIndicator,
              complaintMap,
              clusterIdsByIndicator,
            ),
          )
          .sort((a, b) => b.complaintCount - a.complaintCount)
        const { direct, indirect } = buildClusterRelationships(
          cluster,
          complaintMap,
          db.occurrences,
        )
        const investigations = db.investigations
          .filter(
            (inv) =>
              inv.scope.kind === 'cluster' && inv.scope.clusterId === key,
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        const isAdmin = allows(officer.role, 'administer')
        const activity = db.audit
          .filter(
            (row) =>
              row.resourceType === 'correlation' &&
              (row.resourceId === key || row.resourceId === null) &&
              (isAdmin || row.outcome === 'success'),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 12)
        return {
          overview,
          complaints,
          indicators,
          directRelationships: direct,
          indirectRelationships: indirect,
          investigations,
          activity,
        }
      }),
    run: async (actor, minComplaints = 2) => {
      try {
        await simulate(
          await read((db, config) => {
            identify(db, actor, 'investigate')
            return config
          }, true),
          'write',
        )
        if (!Number.isInteger(minComplaints) || minComplaints < 2) {
          throw new ServiceError('validation')
        }
        return await transact((db) => {
          const officer = identify(db, actor, 'investigate')
          const analysis = computeCorrelationComponents(
            db.occurrences,
            minComplaints,
          )
          const investigatedClusterIds = new Set(
            db.investigations
              .filter((inv) => inv.scope.kind === 'cluster')
              .map((inv) => (inv.scope as { kind: 'cluster'; clusterId: D.Id }).clusterId),
          )
          const existingClusters = db.clusters.length
          const reconciled = reconcileClusters(
            db.clusters,
            analysis.components,
            investigatedClusterIds,
          )
          db.clusters = reconciled.clusters
          const completedAt = now()
          log(
            db,
            officer,
            'correlate',
            'correlation',
            null,
            'success',
            `Correlation run completed (${reconciled.createdCount} created, ${reconciled.updatedCount} updated, ${reconciled.unchangedCount} unchanged, ${reconciled.preservedInvestigatedCount} preserved).`,
          )
          return {
            eligibleComplaints: db.complaints.length,
            canonicalIndicators: db.indicators.length,
            sharedIndicators: analysis.sharedIndicatorIds.size,
            existingClusters,
            createdCount: reconciled.createdCount,
            updatedCount: reconciled.updatedCount,
            unchangedCount: reconciled.unchangedCount,
            preservedInvestigatedCount: reconciled.preservedInvestigatedCount,
            totalClusters: db.clusters.length,
            completedAt,
            preliminary: true as const,
          }
        })
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              db.officers.find((row) => {
                const session = readSession()
                return (
                  session &&
                  session !== 'invalid' &&
                  remaining(session) > 0 &&
                  row.id === session.officerId
                )
              }),
              'correlate',
              'correlation',
              null,
              failure.status === 403 ? 'denied' : 'failed',
            ),
          )
        } catch {
          /* Storage errors cannot be recorded reliably in the affected store. */
        }
        throw failure
      }
    },
    logExport: async (kind, count, actor) => {
      await transact((db) => {
        const officer = identify(db, actor, 'read')
        log(
          db,
          officer,
          'export',
          'intelligence',
          kind,
          'success',
          `Exported ${count} synthetic record(s) as ${kind}.`,
        )
      })
    },
    graph: (key) =>
      readOperation('read', (db) => {
        const cluster = key ? find(db.clusters, key) : undefined
        return db.occurrences
          .filter(
            (row) =>
              !cluster ||
              (cluster.complaintIds.includes(row.complaintId) &&
                cluster.indicatorIds.includes(row.indicatorId)),
          )
          .map((row) => ({
            sourceId: row.complaintId,
            targetId: row.indicatorId,
            kind: 'contains_indicator',
          }))
      }),
  },
  investigations: {
    ...repository((db) => db.investigations),
    overview: () =>
      readOperation('read', (db, _, officer) => {
        const officerMap = new Map(db.officers.map((o) => [o.id, o]))
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const riskMap = new Map<string, D.RiskAssessment>()
        for (const r of db.risk) riskMap.set(r.investigationId, r)
        const reviewMap = new Map<string, D.OfficerReview>()
        for (const rev of db.reviews) reviewMap.set(rev.investigationId, rev)
        const reportSet = new Set(db.reports.map((rep) => rep.investigationId))
        const execMap = new Map<string, D.AgentExecution[]>()
        for (const ex of db.executions) {
          const list = execMap.get(ex.investigationId) ?? []
          list.push(ex)
          execMap.set(ex.investigationId, list)
        }
        const evidenceCountMap = new Map<string, number>()
        for (const ev of db.evidence) {
          evidenceCountMap.set(
            ev.investigationId,
            (evidenceCountMap.get(ev.investigationId) ?? 0) + 1,
          )
        }
        return db.investigations
          .map((inv) =>
            buildInvestigationOverview(
              inv,
              officer,
              officerMap,
              complaintMap,
              riskMap,
              reviewMap,
              reportSet,
              execMap,
              evidenceCountMap,
            ),
          )
          .sort(
            (a, b) =>
              b.investigation.createdAt.localeCompare(
                a.investigation.createdAt,
              ) || a.investigation.id.localeCompare(b.investigation.id),
          )
      }),
    detail: (key) =>
      readOperation('detail', (db, _, officer) => {
        const inv = find(db.investigations, key)
        const officerMap = new Map(db.officers.map((o) => [o.id, o]))
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const indicatorMap = new Map(db.indicators.map((i) => [i.id, i]))
        const occByIndicator = new Map<string, D.IndicatorOccurrence[]>()
        for (const occ of db.occurrences) {
          const list = occByIndicator.get(occ.indicatorId) ?? []
          list.push(occ)
          occByIndicator.set(occ.indicatorId, list)
        }
        const clusterIdsByIndicator = new Map<string, string[]>()
        for (const cl of db.clusters) {
          for (const indId of cl.indicatorIds) {
            const list = clusterIdsByIndicator.get(indId) ?? []
            list.push(cl.id)
            clusterIdsByIndicator.set(indId, list)
          }
        }
        const execs = db.executions.filter((e) => e.investigationId === key)
        const execIds = new Set(execs.map((e) => e.id))
        const findings = db.findings.filter((f) => execIds.has(f.executionId))
        const risk = db.risk.find((r) => r.investigationId === key) ?? null
        const evidence = db.evidence.filter((e) => e.investigationId === key)
        const review = db.reviews.find((r) => r.investigationId === key) ?? null
        const report = db.reports.find((r) => r.investigationId === key) ?? null

        const riskMap = new Map(risk ? [[key, risk]] : [])
        const reviewMap = new Map(review ? [[key, review]] : [])
        const reportSet = new Set(report ? [key] : [])
        const execMap = new Map([[key, execs]])
        const evidenceCountMap = new Map([[key, evidence.length]])

        const overview = buildInvestigationOverview(
          inv,
          officer,
          officerMap,
          complaintMap,
          riskMap,
          reviewMap,
          reportSet,
          execMap,
          evidenceCountMap,
        )

        const sourceComplaintIds = inv.scopeSnapshot
          ? inv.scopeSnapshot.complaintIds
          : inv.scope.kind === 'complaint'
            ? [inv.scope.complaintId]
            : db.clusters.find(
                (c) =>
                  inv.scope.kind === 'cluster' &&
                  c.id === inv.scope.clusterId,
              )?.complaintIds ?? []
        const complaints = sourceComplaintIds
          .map((cid) => complaintMap.get(cid))
          .filter((item): item is D.Complaint => item !== undefined)

        const currentIndIdSet = new Set<string>()
        for (const cid of sourceComplaintIds) {
          for (const occ of db.occurrences) {
            if (occ.complaintId === cid) currentIndIdSet.add(occ.indicatorId)
          }
        }
        const sourceIndicatorIds = inv.scopeSnapshot
          ? inv.scopeSnapshot.indicatorIds
          : Array.from(currentIndIdSet)
        const indicators = sourceIndicatorIds
          .map((indId) => indicatorMap.get(indId))
          .filter((item): item is D.DigitalIndicator => item !== undefined)
          .map((indicator) =>
            buildIndicatorOverview(
              db,
              indicator,
              occByIndicator,
              complaintMap,
              clusterIdsByIndicator,
            ),
          )
        const clusters = db.clusters.filter(
          (cl) =>
            (inv.scope.kind === 'cluster' && cl.id === inv.scope.clusterId) ||
            cl.complaintIds.some((cid) => sourceComplaintIds.includes(cid)),
        )

        const isAdmin = allows(officer.role, 'administer')
        const canReview = allows(officer.role, 'review')
        const timeline: D.InvestigationTimelineItem[] = [
          {
            id: `${inv.id}-created`,
            kind: 'created' as const,
            label: 'Investigation queued',
            status: 'queued',
            timestamp: inv.createdAt,
            detail: overview.sourceReference,
          },
          ...execs.map((ex) => ({
            id: ex.id,
            kind: 'agent' as const,
            label: ex.agent,
            status: ex.status,
            timestamp: ex.startedAt,
            detail:
              ex.elapsedMs !== null ? `${ex.elapsedMs} ms` : undefined,
          })),
          ...(risk
            ? [
                {
                  id: risk.id,
                  kind: 'risk' as const,
                  label: 'Preliminary risk assessed',
                  status: risk.level,
                  timestamp: risk.createdAt,
                  detail: `Score ${risk.score}`,
                },
              ]
            : []),
          ...(evidence.length > 0
            ? [
                {
                  id: `${inv.id}-evidence`,
                  kind: 'evidence' as const,
                  label: 'Synthetic evidence recorded',
                  status: 'available',
                  timestamp: evidence[0].collectedAt,
                  detail: `${evidence.length} record(s)`,
                },
              ]
            : []),
          ...(review && canReview
            ? [
                {
                  id: review.id,
                  kind: 'review' as const,
                  label: 'Officer review recorded',
                  status: review.decision,
                  timestamp: review.createdAt,
                },
              ]
            : []),
          ...(report
            ? [
                {
                  id: report.id,
                  kind: 'report' as const,
                  label: 'Report record available',
                  status: report.classification,
                  timestamp: report.createdAt,
                },
              ]
            : []),
          ...db.audit
            .filter(
              (row) =>
                row.resourceType === 'investigation' &&
                row.resourceId === key &&
                (isAdmin || row.outcome === 'success') &&
                row.action !== 'record-status',
            )
            .map((row) => ({
              id: row.id,
              kind: 'audit' as const,
              label: row.action,
              status: row.outcome,
              timestamp: row.createdAt,
              detail: row.description,
            })),
        ].sort((a, b) => b.timestamp.localeCompare(a.timestamp))

        return {
          overview,
          complaints,
          indicators,
          clusters,
          executions: execs,
          findings,
          risk,
          evidence,
          review: canReview ? review : null,
          report,
          timeline,
          currentIndicatorCount: currentIndIdSet.size,
        }
      }),
    start: (scope, actor, config) =>
      mutate(
        actor,
        'investigate',
        'queue',
        'investigation',
        null,
        (db, officer) => {
          if (
            !scope ||
            (scope.kind !== 'complaint' && scope.kind !== 'cluster')
          ) {
            throw new ServiceError('validation')
          }
          const configErrors = validateInvestigationConfig(config)
          if (Object.keys(configErrors).length > 0) {
            throw new ServiceError('validation', configErrors)
          }
          const checked: D.InvestigationScope =
            scope.kind === 'complaint'
              ? {
                  kind: 'complaint',
                  complaintId: find(db.complaints, scope.complaintId).id,
                }
              : {
                  kind: 'cluster',
                  clusterId: find(db.clusters, scope.clusterId).id,
                }
          const existingActive = db.investigations.find(
            (item) =>
              isActiveInvestigationStatus(item.status) &&
              sameInvestigationScope(item.scope, checked),
          )
          if (existingActive) {
            throw new ServiceError(
              'conflict',
              { scope: 'active_exists' },
              existingActive.id,
            )
          }
          const timestamp = now()
          const row: D.Investigation = {
            id: 'INV-' + id().slice(0, 8).toUpperCase(),
            scope: checked,
            status: 'queued',
            investigatorId: officer.id,
            createdAt: timestamp,
            updatedAt: timestamp,
            ...(config?.title?.trim() ? { title: config.title.trim() } : {}),
            ...(config?.objective?.trim()
              ? { objective: config.objective.trim() }
              : {}),
            ...(config?.priority ? { priority: config.priority } : {}),
            scopeSnapshot: buildScopeSnapshot(db, checked, timestamp),
          }
          db.investigations.push(row)
          return row
        },
      ),
    execute: async (key, actor, options) => {
      try {
        await simulate(
          await read((db, config) => {
            identify(db, actor, 'investigate')
            return config
          }, true),
          'write',
        )
        return await startExecution(
          key,
          actor,
          (db, a) => identify(db, a, 'investigate'),
          options?.scenario,
        )
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              db.officers.find((row) => {
                const session = readSession()
                return (
                  session &&
                  session !== 'invalid' &&
                  remaining(session) > 0 &&
                  row.id === session.officerId
                )
              }),
              'execution-start',
              'investigation',
              key,
              failure.status === 403 ? 'denied' : 'failed',
            ),
          )
        } catch {
          /* Storage errors cannot be recorded reliably in the affected store. */
        }
        throw failure
      }
    },
    cancel: async (key, actor, reason) => {
      try {
        await simulate(
          await read((db, config) => {
            identify(db, actor, 'investigate')
            return config
          }, true),
          'write',
        )
        return await cancelExecution(
          key,
          actor,
          (db, a) => identify(db, a, 'investigate'),
          reason,
        )
      } catch (error) {
        const failure = knownError(error)
        try {
          await transact((db) =>
            log(
              db,
              db.officers.find((row) => {
                const session = readSession()
                return (
                  session &&
                  session !== 'invalid' &&
                  remaining(session) > 0 &&
                  row.id === session.officerId
                )
              }),
              'cancel',
              'investigation',
              key,
              failure.status === 403 ? 'denied' : 'failed',
            ),
          )
        } catch {
          /* Storage errors cannot be recorded reliably in the affected store. */
        }
        throw failure
      }
    },
  },
  agents: {
    list: (key) =>
      readOperation('detail', (db) => {
        find(db.investigations, key)
        return db.executions.filter((row) => row.investigationId === key)
      }),
    findings: (key) =>
      readOperation('detail', (db) => {
        find(db.investigations, key)
        const executions = new Set(
          db.executions
            .filter((row) => row.investigationId === key)
            .map((row) => row.id),
        )
        return db.findings.filter((row) => executions.has(row.executionId))
      }),
    monitor: (key) =>
      readOperation('detail', (db, config, officer) => {
        const inv = find(db.investigations, key)
        const owner = db.officers.find((o) => o.id === inv.investigatorId)
        const sourceReference =
          inv.scope.kind === 'complaint'
            ? db.complaints.find(
                (c) =>
                  inv.scope.kind === 'complaint' &&
                  c.id === inv.scope.complaintId,
              )?.reference ?? inv.scope.complaintId
            : inv.scope.clusterId
        const sourceComplaintIds = inv.scopeSnapshot
          ? inv.scopeSnapshot.complaintIds
          : inv.scope.kind === 'complaint'
            ? [inv.scope.complaintId]
            : db.clusters.find(
                (cl) =>
                  inv.scope.kind === 'cluster' &&
                  cl.id === inv.scope.clusterId,
              )?.complaintIds ?? []
        const indicatorCount = inv.scopeSnapshot
          ? inv.scopeSnapshot.indicatorIds.length
          : new Set(
              db.occurrences
                .filter((occ) => sourceComplaintIds.includes(occ.complaintId))
                .map((occ) => occ.indicatorId),
            ).size
        const executions = db.executions.filter(
          (row) => row.investigationId === key,
        )
        const orderedExecutions = WORKFLOW_AGENTS.map((def) =>
          executions.find((row) => row.agent === def.id),
        ).filter((item): item is D.AgentExecution => item !== undefined)
        const isAdmin = allows(officer.role, 'administer')
        const canMutate =
          allows(officer.role, 'investigate') &&
          (inv.investigatorId === officer.id || isAdmin)
        const events: D.ExecutionTimelineEvent[] = []
        events.push({
          id: `${inv.id}-created`,
          agent: null,
          category: 'lifecycle',
          status: 'queued',
          message: `Investigation queued (${sourceReference}).`,
          timestamp: inv.createdAt,
        })
        if (inv.executionRun) {
          events.push({
            id: `${inv.executionRun.runId}-start`,
            agent: null,
            category: 'lifecycle',
            status: 'running',
            message: `Simulated run ${inv.executionRun.runId} started (scenario: ${inv.executionRun.scenario}).`,
            timestamp: inv.executionRun.startedAt,
          })
        }
        for (const ex of orderedExecutions) {
          if (ex.status === 'waiting') continue
          const cat: D.ExecutionTimelineEvent['category'] =
            ex.status === 'cancelled'
              ? 'cancel'
              : ex.status === 'skipped'
                ? 'skip'
                : ex.status === 'failed' || ex.status === 'timeout'
                  ? 'error'
                  : ex.executionMode === 'fallback'
                    ? 'fallback'
                    : 'agent'
          events.push({
            id: `${ex.id}-event`,
            agent: ex.agent,
            category: cat,
            status: ex.status,
            message:
              ex.summary ??
              (ex.errorMessage ??
                (ex.status === 'running'
                  ? `Agent ${ex.agent} running.`
                  : `Agent ${ex.agent} ${ex.status}.`)),
            timestamp: ex.completedAt ?? ex.startedAt,
          })
        }
        if (inv.executionRun?.completedAt && inv.executionRun.terminalOutcome) {
          events.push({
            id: `${inv.executionRun.runId}-end`,
            agent: null,
            category:
              inv.executionRun.terminalOutcome === 'cancelled'
                ? 'cancel'
                : inv.executionRun.terminalOutcome === 'failed'
                  ? 'error'
                  : 'lifecycle',
            status: inv.executionRun.terminalOutcome,
            message: `Run ${inv.executionRun.runId} ended as ${inv.executionRun.terminalOutcome}.`,
            timestamp: inv.executionRun.completedAt,
          })
        }
        events.sort((a, b) => b.timestamp.localeCompare(a.timestamp))

        return {
          investigation: inv,
          sourceReference,
          ownerName: owner?.name ?? inv.investigatorId,
          complaintCount: sourceComplaintIds.length,
          indicatorCount,
          executions: orderedExecutions,
          events,
          configuredScenario: resolveExecutionScenario(config.scenario),
          canStart: canMutate && inv.status === 'queued' && executions.length === 0,
          canCancel:
            canMutate && (inv.status === 'queued' || inv.status === 'running'),
          isLegacySeededRunning: inv.status === 'running' && !inv.executionRun,
          recoveredAt: null,
        }
      }),
    workflow: () => WORKFLOW_AGENTS,
    recover: () => recoverActiveExecutions(),
  },
  intelligence: {
    website: (key) =>
      readOperation('detail', (db) => ({
        url: indicator(db, key, 'url'),
        tlsVerified: null,
        flags: [],
      })),
    domain: (key) =>
      readOperation('detail', (db) => {
        const host = indicator(db, key, 'domain')
        const cluster = db.clusters.find((row) =>
          row.indicatorIds.includes(key),
        )
        return {
          host,
          addresses: db.indicators
            .filter(
              (row) =>
                row.type === 'ip_address' &&
                cluster?.indicatorIds.includes(row.id),
            )
            .map((row) => row.normalized),
          nameservers: [],
        }
      }),
    infrastructure: () =>
      readOperation('read', (db) =>
        db.clusters.flatMap((cluster) => {
          const members = db.indicators.filter((row) =>
            cluster.indicatorIds.includes(row.id),
          )
          return members
            .filter((row) => row.type === 'ip_address')
            .map((row) => ({
              sharedAddress: row.normalized,
              hosts: members
                .filter((host) => host.type === 'domain')
                .map((host) => host.normalized),
            }))
        }),
      ),
    payment: (key) =>
      readOperation('detail', (db) => ({
        handle: indicator(db, key, 'upi'),
        accountVerified: null,
      })),
      context: (key) =>
        readOperation('ai', (db, config) => {
          const row = find(db.investigations, key)
          if (!availableResults(row))
            throw new ServiceError('conflict', undefined, key)
          const fallbackReason =
            config.scenario === 'ai-timeout'
              ? 'timeout'
              : config.scenario === 'ai-unavailable'
                ? 'model_unavailable'
                : null
          return {
            mode: fallbackReason ? 'fallback' : 'mock',
            fallbackReason,
            summary: 'Synthetic contextual summary for ' + key + '.',
          }
        }),
      overview: (key) =>
        readOperation('detail', (db) => {
          const inv = find(db.investigations, key)
          const owner = db.officers.find((o) => o.id === inv.investigatorId)
          const sourceReference =
            inv.scope.kind === 'complaint'
              ? db.complaints.find(
                  (c) =>
                    inv.scope.kind === 'complaint' &&
                    c.id === inv.scope.complaintId,
                )?.reference ?? inv.scope.complaintId
              : inv.scope.clusterId
          const execs = db.executions.filter((e) => e.investigationId === key)
          const execIds = new Set(execs.map((e) => e.id))
          const legacyFindingsCount = db.findings.filter((f) =>
            execIds.has(f.executionId),
          ).length
          const hasHistoricalRisk = db.risk.some((r) => r.investigationId === key)
          const records = (db.specialistResults ?? []).filter(
            (r) => r.investigationId === key,
          )
          const specialistAgents: D.SpecialistAgent[] = [
            'website',
            'domain',
            'payment',
            'context',
          ]
          const slots = {} as Record<D.SpecialistAgent, D.SpecialistSlotSummary>
          let totalObservations = 0
          let totalSources = 0
          let completedSpecialists = 0
          let fallbackUsed = false

          for (const agent of specialistAgents) {
            const exec = execs.find((e) => e.agent === agent) ?? null
            const rec =
              records
                .filter((r) => r.agent === agent)
                .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))[0] ??
              null
            const isLegacyHistorical = Boolean(
              exec && !rec && exec.status === 'completed' && !inv.executionRun,
            )
            let availability: D.SpecialistAvailability = 'not_executed'
            if (rec) availability = rec.availability
            else if (!exec) availability = 'not_executed'
            else if (exec.status === 'waiting') availability = 'waiting'
            else if (exec.status === 'running') availability = 'running'
            else if (exec.status === 'skipped') availability = 'skipped'
            else if (exec.status === 'failed' || exec.status === 'timeout')
              availability = 'failed'
            else if (isLegacyHistorical) availability = 'historical_unavailable'

            if (rec) {
              totalObservations += rec.observationCount
              totalSources += rec.sourceCount
              if (rec.availability === 'available' || rec.availability === 'fallback')
                completedSpecialists++
              if (rec.analysisMode === 'fallback') fallbackUsed = true
            }
            slots[agent] = {
              agent,
              availability,
              executionStatus: exec?.status ?? 'not_run',
              analysisMode: rec?.analysisMode ?? exec?.executionMode ?? null,
              fallbackReason: rec?.fallbackReason ?? exec?.fallbackReason ?? null,
              sourceCount: rec?.sourceCount ?? 0,
              observationCount: rec?.observationCount ?? 0,
              analyzedAt: rec?.analyzedAt ?? null,
              resultId: rec?.id ?? null,
              isLegacyHistorical,
              route: `/investigations/${encodeURIComponent(key)}/intelligence/${agent}`,
            }
          }

          return {
            investigation: inv,
            sourceReference,
            ownerName: owner?.name ?? inv.investigatorId,
            slots,
            totalObservations,
            totalSources,
            completedSpecialists,
            fallbackUsed,
            hasLegacyFindingsOnly:
              records.length === 0 && legacyFindingsCount > 0,
            legacyFindingsCount,
            hasHistoricalRisk,
          }
        }),
      result: (key, agent) =>
        readOperation('detail', (db) => {
          const validAgents: readonly D.SpecialistAgent[] = [
            'website',
            'domain',
            'payment',
            'context',
          ]
          if (!validAgents.includes(agent)) {
            throw new ServiceError('bad_request')
          }
          const inv = find(db.investigations, key)
          const owner = db.officers.find((o) => o.id === inv.investigatorId)
          const sourceReference =
            inv.scope.kind === 'complaint'
              ? db.complaints.find(
                  (c) =>
                    inv.scope.kind === 'complaint' &&
                    c.id === inv.scope.complaintId,
                )?.reference ?? inv.scope.complaintId
              : inv.scope.clusterId
          const execution =
            db.executions.find(
              (e) => e.investigationId === key && e.agent === agent,
            ) ?? null
          const record =
            (db.specialistResults ?? [])
              .filter((r) => r.investigationId === key && r.agent === agent)
              .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))[0] ??
            null
          const isLegacyHistorical = Boolean(
            execution &&
              !record &&
              execution.status === 'completed' &&
              !inv.executionRun,
          )
          let availability: D.SpecialistAvailability = 'not_executed'
          if (record) availability = record.availability
          else if (!execution) availability = 'not_executed'
          else if (execution.status === 'waiting') availability = 'waiting'
          else if (execution.status === 'running') availability = 'running'
          else if (execution.status === 'skipped') availability = 'skipped'
          else if (
            execution.status === 'failed' ||
            execution.status === 'timeout'
          )
            availability = 'failed'
          else if (isLegacyHistorical) availability = 'historical_unavailable'
          return {
            investigation: inv,
            sourceReference,
            ownerName: owner?.name ?? inv.investigatorId,
            agent,
            availability,
            execution,
            record,
            isLegacyHistorical,
          }
        }),
  },
  risk: {
    ...repository((db) => db.risk),
    overview: () =>
      readOperation('read', (db) => {
        const officerMap = new Map(db.officers.map((o) => [o.id, o]))
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const execMap = new Map<string, D.AgentExecution[]>()
        for (const ex of db.executions) {
          const list = execMap.get(ex.investigationId) ?? []
          list.push(ex)
          execMap.set(ex.investigationId, list)
        }
        const riskMap = new Map<string, D.RiskAssessment>()
        for (const r of db.risk) {
          const prev = riskMap.get(r.investigationId)
          if (!prev || r.createdAt.localeCompare(prev.createdAt) > 0) {
            riskMap.set(r.investigationId, r)
          }
        }
        return db.investigations
          .map((inv): D.RiskOverviewItem => {
            const assessment = riskMap.get(inv.id) ?? null
            const riskExec = (execMap.get(inv.id) ?? []).find(
              (e) => e.agent === 'risk',
            )
            const sourceReference =
              inv.scope.kind === 'complaint'
                ? complaintMap.get(inv.scope.complaintId)?.reference ??
                  inv.scope.complaintId
                : inv.scope.clusterId
            const isHistorical = Boolean(assessment && !assessment.modelVersion)
            const coverageCount = assessment?.coverage?.length ?? 0
            const contributionCount =
              assessment?.contributions?.length ?? assessment?.flags.length ?? 0
            let availability: D.RiskOverviewItem['availability'] = 'not_assessed'
            if (assessment) {
              if (isHistorical) availability = 'historical_incomplete'
              else if (coverageCount < 5) availability = 'partial_inputs'
              else availability = 'available'
            } else if (riskExec?.status === 'waiting') availability = 'waiting'
            else if (riskExec?.status === 'running') availability = 'running'
            else if (
              riskExec?.status === 'failed' ||
              riskExec?.status === 'timeout'
            )
              availability = 'failed'

            return {
              investigation: inv,
              sourceReference,
              ownerName:
                officerMap.get(inv.investigatorId)?.name ?? inv.investigatorId,
              assessment,
              availability,
              coverageCount,
              contributionCount,
              isHistorical,
            }
          })
          .sort(
            (a, b) =>
              (b.assessment?.score ?? -1) - (a.assessment?.score ?? -1) ||
              b.investigation.updatedAt.localeCompare(a.investigation.updatedAt),
          )
      }),
    detail: (key) =>
      readOperation('detail', (db) => {
        const inv = find(db.investigations, key)
        const owner = db.officers.find((o) => o.id === inv.investigatorId)
        const sourceReference =
          inv.scope.kind === 'complaint'
            ? db.complaints.find(
                (c) =>
                  inv.scope.kind === 'complaint' &&
                  c.id === inv.scope.complaintId,
              )?.reference ?? inv.scope.complaintId
            : inv.scope.clusterId
        const execution =
          db.executions.find(
            (e) => e.investigationId === key && e.agent === 'risk',
          ) ?? null
        const assessment =
          db.risk
            .filter((r) => r.investigationId === key)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
        const isHistorical = Boolean(assessment && !assessment.modelVersion)
        const coverageCount = assessment?.coverage?.length ?? 0
        const contributionCount =
          assessment?.contributions?.length ?? assessment?.flags.length ?? 0
        let availability: D.RiskOverviewItem['availability'] = 'not_assessed'
        if (assessment) {
          if (isHistorical) availability = 'historical_incomplete'
          else if (coverageCount < 5) availability = 'partial_inputs'
          else availability = 'available'
        } else if (execution?.status === 'waiting') availability = 'waiting'
        else if (execution?.status === 'running') availability = 'running'
        else if (
          execution?.status === 'failed' ||
          execution?.status === 'timeout'
        )
          availability = 'failed'
        return {
          item: {
            investigation: inv,
            sourceReference,
            ownerName: owner?.name ?? inv.investigatorId,
            assessment,
            availability,
            coverageCount,
            contributionCount,
            isHistorical,
          },
          execution,
          policySnapshot: {
            weights: { ...BACKEND_RISK_WEIGHTS },
            thresholds: BACKEND_RISK_THRESHOLDS,
            version: RISK_POLICY_VERSION,
          },
        }
      }),
  },
  evidence: {
    ...repository((db) => db.evidence),
    overview: () =>
      readOperation('read', (db) => {
        const invMap = new Map(db.investigations.map((i) => [i.id, i]))
        const officerMap = new Map(db.officers.map((o) => [o.id, o]))
        const contentSet = new Set(db.contents.map((c) => c.id))
        return db.evidence
          .map((record): D.EvidenceOverviewItem => {
            const inv = invMap.get(record.investigationId)
            return {
              record,
              sourceReference: record.sourceReference,
              investigationStatus: inv?.status ?? 'queued',
              ownerName: inv
                ? officerMap.get(inv.investigatorId)?.name ?? inv.investigatorId
                : '—',
              payloadAvailable: contentSet.has(record.contentReference),
              isHistorical: !record.runId,
            }
          })
          .sort((a, b) =>
            b.record.collectedAt.localeCompare(a.record.collectedAt),
          )
      }),
    detail: (key) =>
      readOperation('detail', (db, _, officer) => {
        const record = find(db.evidence, key)
        const inv = db.investigations.find((i) => i.id === record.investigationId)
        const owner = inv
          ? db.officers.find((o) => o.id === inv.investigatorId)
          : undefined
        const content =
          db.contents.find((c) => c.id === record.contentReference) ?? null
        const fullText = content?.text ?? null
        const contentTruncated =
          fullText !== null && fullText.length > EVIDENCE_LIMITS.maxPreviewChars
        const contentText =
          fullText !== null
            ? fullText.slice(0, EVIDENCE_LIMITS.maxPreviewChars)
            : null
        const isAdmin = allows(officer.role, 'administer')
        const activity = db.audit
          .filter(
            (row) =>
              row.resourceType === 'evidence' &&
              row.resourceId === key &&
              (isAdmin || row.outcome === 'success'),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        return {
          item: {
            record,
            sourceReference: record.sourceReference,
            investigationStatus: inv?.status ?? 'queued',
            ownerName: owner?.name ?? inv?.investigatorId ?? '—',
            payloadAvailable: content !== null,
            isHistorical: !record.runId,
          },
          contentText,
          contentTruncated,
          activity,
          downloadAllowed: content !== null && record.integrity !== 'modified',
          downloadFileName: safeDownloadFileName(
            record.fileName ?? `${record.id}.txt`,
            record.contentType,
          ),
        }
      }),
    async verify(key, actor) {
      const input = await readOperation('detail', (db) => {
        const record = find(db.evidence, key)
        const content =
          db.contents.find((c) => c.id === record.contentReference) ?? null
        return { record, text: content?.text ?? null }
      })
      const check = await verifyEvidenceBytes(input.record, input.text)
      await mutate(actor, 'read', 'verify', 'evidence', key, (db) => {
        const current = find(db.evidence, key)
        const content =
          db.contents.find((c) => c.id === current.contentReference) ?? null
        if (
          (content?.text ?? null) !== input.text ||
          current.sha256 !== input.record.sha256 ||
          current.bytes !== input.record.bytes
        )
          throw new ServiceError('conflict')
        if (!check.payloadMissing) {
          current.integrity = check.intact ? 'verified' : 'modified'
          current.lastVerifiedAt = check.verifiedAt
          current.lastComputedSha256 = check.computedSha256
        }
        return current
      })
      return {
        evidenceId: key,
        intact: check.intact,
        computedSha256: check.computedSha256,
        payloadMissing: check.payloadMissing,
        byteSize: check.byteSize,
        verifiedAt: check.verifiedAt,
      }
    },
    async batchVerify(ids, actor) {
      if (!Array.isArray(ids) || ids.length > EVIDENCE_LIMITS.maxBatchVerify) {
        throw new ServiceError('validation')
      }
      const results: D.EvidenceIntegrityResult[] = []
      for (const eid of Array.from(new Set(ids))) {
        try {
          results.push(await mockServices.evidence.verify(eid, actor))
        } catch {
          results.push({
            evidenceId: eid,
            intact: false,
            computedSha256: '',
            payloadMissing: true,
            verifiedAt: now(),
          })
        }
      }
      return results
    },
    async download(key) {
      const input = await readOperation('detail', (db) =>
        evidenceInput(db, key),
      )
      if (!(await integrity(input.record, input.text)).intact)
        throw new ServiceError('conflict', undefined, key)
      return new Blob([input.text], { type: 'application/octet-stream' })
    },
  },
  reviews: {
    ...repository((db) => db.reviews),
    queue: () =>
      readOperation(
        'read',
        (db, _, officer) => {
          const officerMap = new Map(db.officers.map((o) => [o.id, o]))
          const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
          const riskMap = new Map<string, D.RiskAssessment>()
          for (const r of db.risk) {
            const prev = riskMap.get(r.investigationId)
            if (!prev || r.createdAt.localeCompare(prev.createdAt) > 0) {
              riskMap.set(r.investigationId, r)
            }
          }
          return db.investigations
            .filter((inv) => isInvestigationReviewEligible(inv))
            .map((inv): D.ReviewQueueEntry => {
              const latest = latestReviewForInvestigation(db.reviews, inv.id)
              const reviewState = resolveReviewState(inv, latest)
              const risk = riskMap.get(inv.id)
              const evRows = db.evidence.filter(
                (e) => e.investigationId === inv.id,
              )
              const selfOwned = inv.investigatorId === officer.id
              const sourceReference =
                inv.scope.kind === 'complaint'
                  ? complaintMap.get(inv.scope.complaintId)?.reference ??
                    inv.scope.complaintId
                  : inv.scope.clusterId
              return {
                investigation: inv,
                sourceReference,
                ownerName:
                  officerMap.get(inv.investigatorId)?.name ??
                  inv.investigatorId,
                reviewState,
                riskLevel: risk?.level ?? null,
                riskScore: risk?.score ?? null,
                evidenceCount: evRows.length,
                evidenceModifiedCount: evRows.filter(
                  (e) => e.integrity === 'modified',
                ).length,
                evidenceUncheckedCount: evRows.filter(
                  (e) => e.integrity === 'unchecked',
                ).length,
                eligibleForCurrentOfficer: canOfficerDecideReview(
                  inv,
                  officer,
                  reviewState,
                ),
                selfOwned,
                latestReview: latest,
                submittedAt: inv.reviewSubmission?.submittedAt ?? inv.updatedAt,
              }
            })
            .sort((a, b) => {
              const aPending = a.reviewState === 'pending' ? 0 : 1
              const bPending = b.reviewState === 'pending' ? 0 : 1
              if (aPending !== bPending) return aPending - bPending
              return (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '')
            })
        },
        'review',
      ),
    detail: (key) =>
      readOperation(
        'detail',
        (db, _, officer) => {
          const inv = find(db.investigations, key)
          const officerMap = new Map(db.officers.map((o) => [o.id, o]))
          const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
          const reviews = db.reviews
            .filter((r) => r.investigationId === key)
            .sort(
              (a, b) =>
                (b.revision ?? 1) - (a.revision ?? 1) ||
                b.createdAt.localeCompare(a.createdAt),
            )
          const latest = reviews[0] ?? null
          const reviewState = resolveReviewState(inv, latest)
          const risk =
            db.risk
              .filter((r) => r.investigationId === key)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
          const evidence = db.evidence.filter((e) => e.investigationId === key)
          const sourceComplaintIds = inv.scopeSnapshot
            ? inv.scopeSnapshot.complaintIds
            : inv.scope.kind === 'complaint'
              ? [inv.scope.complaintId]
              : db.clusters.find(
                  (c) =>
                    inv.scope.kind === 'cluster' &&
                    c.id === inv.scope.clusterId,
                )?.complaintIds ?? []
          const complaints = sourceComplaintIds
            .map((cid) => complaintMap.get(cid))
            .filter((c): c is D.Complaint => c !== undefined)
          const indicatorCount = inv.scopeSnapshot
            ? inv.scopeSnapshot.indicatorIds.length
            : new Set(
                db.occurrences
                  .filter((o) => sourceComplaintIds.includes(o.complaintId))
                  .map((o) => o.indicatorId),
              ).size
          const reviewerNames: Record<string, string> = {}
          for (const rev of reviews) {
            reviewerNames[rev.reviewerId] =
              officerMap.get(rev.reviewerId)?.name ?? rev.reviewerId
          }
          const sourceReference =
            inv.scope.kind === 'complaint'
              ? complaints[0]?.reference ?? inv.scope.complaintId
              : inv.scope.clusterId

          return {
            entry: {
              investigation: inv,
              sourceReference,
              ownerName:
                officerMap.get(inv.investigatorId)?.name ?? inv.investigatorId,
              reviewState,
              riskLevel: risk?.level ?? null,
              riskScore: risk?.score ?? null,
              evidenceCount: evidence.length,
              evidenceModifiedCount: evidence.filter(
                (e) => e.integrity === 'modified',
              ).length,
              evidenceUncheckedCount: evidence.filter(
                (e) => e.integrity === 'unchecked',
              ).length,
              eligibleForCurrentOfficer: canOfficerDecideReview(
                inv,
                officer,
                reviewState,
              ),
              selfOwned: inv.investigatorId === officer.id,
              latestReview: latest,
              submittedAt: inv.reviewSubmission?.submittedAt ?? inv.updatedAt,
            },
            reviews,
            reviewerNames,
            complaints,
            indicatorCount,
            executions: db.executions.filter((e) => e.investigationId === key),
            specialistOverview: null,
            risk,
            evidence,
            reports: db.reports
              .filter((r) => r.investigationId === key)
              .sort((a, b) => (b.version ?? 1) - (a.version ?? 1)),
            canSubmit: canOfficerSubmitReview(inv, officer, reviewState),
            canDecide: canOfficerDecideReview(inv, officer, reviewState),
          }
        },
        'read',
      ),
    history: () =>
      readOperation(
        'read',
        (db) => {
          const officerMap = new Map(db.officers.map((o) => [o.id, o]))
          const invMap = new Map(db.investigations.map((i) => [i.id, i]))
          const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
          return [...db.reviews]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((review) => {
              const inv = invMap.get(review.investigationId)
              const sourceReference = inv
                ? inv.scope.kind === 'complaint'
                  ? complaintMap.get(inv.scope.complaintId)?.reference ??
                    inv.scope.complaintId
                  : inv.scope.clusterId
                : review.investigationId
              return {
                review,
                sourceReference,
                ownerName: inv
                  ? officerMap.get(inv.investigatorId)?.name ??
                    inv.investigatorId
                  : '—',
                reviewerName:
                  officerMap.get(review.reviewerId)?.name ?? review.reviewerId,
              }
            })
        },
        'review',
      ),
    submit: (key, actor, note) =>
      mutate(
        actor,
        'investigate',
        'review-submit',
        'investigation',
        key,
        (db, officer) => {
          const inv = find(db.investigations, key)
          if (!isInvestigationReviewEligible(inv)) {
            throw new ServiceError('conflict', { status: 'ineligible' }, key)
          }
          if (
            inv.investigatorId !== officer.id &&
            !allows(officer.role, 'administer')
          ) {
            throw new ServiceError('forbidden')
          }
          const latest = latestReviewForInvestigation(db.reviews, key)
          const state = resolveReviewState(inv, latest)
          if (state !== 'not_submitted' && state !== 'returned') {
            throw new ServiceError('conflict', { review: 'already_pending' }, key)
          }
          const submittedAt = now()
          const nextRev = (inv.reviewSubmission?.revision ?? 0) + 1
          inv.reviewSubmission = {
            submittedBy: officer.id,
            submittedAt,
            runId: inv.executionRun?.runId ?? null,
            ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {}),
            revision: nextRev,
          }
          inv.updatedAt = submittedAt
          // Notify independent eligible reviewers (never notify owner as reviewer)
          for (const candidate of db.officers) {
            if (
              candidate.active &&
              candidate.id !== inv.investigatorId &&
              allows(candidate.role, 'review')
            ) {
              const notifId = `NOTICE-REV-SUB-${key}-${nextRev}-${candidate.id}`
              if (!db.notifications.some((n) => n.id === notifId)) {
                db.notifications.push({
                  id: notifId,
                  label: 'reviewSubmitted',
                  resource: { kind: 'investigation', id: key },
                  read: false,
                  recipientId: candidate.id,
                  createdAt: submittedAt,
                })
              }
            }
          }
          return inv
        },
      ),
    async decide(key, decision, comment, actor, options) {
      const assets =
        decision === 'approved'
          ? await readOperation('read', (db) =>
              db.evidence
                .filter((item) => item.investigationId === key)
                .map((item) => {
                  const content =
                    db.contents.find((c) => c.id === item.contentReference) ??
                    null
                  return { record: item, text: content?.text ?? null }
                }),
            )
          : []
      const checks = await Promise.all(
        assets.map((item) => verifyEvidenceBytes(item.record, item.text)),
      )
      return mutate(
        actor,
        'review',
        'decide',
        'investigation',
        key,
        (db, officer) => {
          const row = find(db.investigations, key)
          // Mandatory self-review prohibition — applies to administrators too.
          if (row.investigatorId === officer.id) {
            throw new ServiceError('forbidden')
          }
          const latest = latestReviewForInvestigation(db.reviews, key)
          const state = resolveReviewState(row, latest)
          if (!isInvestigationReviewEligible(row) || state !== 'pending') {
            throw new ServiceError('conflict', { review: 'not_pending' }, key)
          }
          if (
            !['approved', 'returned', 'rejected'].includes(decision) ||
            typeof comment !== 'string' ||
            comment.trim().length < 3 ||
            comment.length > 2000
          ) {
            throw new ServiceError('validation', { comment: 'length' })
          }
          if (
            decision === 'approved' &&
            (!assets.length ||
              checks.some((result) => !result.intact || result.payloadMissing) ||
              db.evidence.filter((item) => item.investigationId === key)
                .length !== assets.length ||
              assets.some((item) => {
                const current = db.evidence.find(
                  (e) => e.id === item.record.id,
                )
                const content = current
                  ? db.contents.find((c) => c.id === current.contentReference)
                  : undefined
                return (
                  !current ||
                  (content?.text ?? null) !== item.text ||
                  current.sha256 !== item.record.sha256 ||
                  current.bytes !== item.record.bytes
                )
              }))
          ) {
            throw new ServiceError(
              'conflict',
              { evidence: 'integrity_required' },
              key,
            )
          }
          const createdAt = now()
          const nextRevision = (latest?.revision ?? 0) + 1
          const evRows = db.evidence.filter((e) => e.investigationId === key)
          const evSnapshot: D.ReviewEvidenceSnapshot = {
            total: evRows.length,
            verified:
              decision === 'approved'
                ? checks.filter((c) => c.intact).length
                : evRows.filter((e) => e.integrity === 'verified').length,
            modified: evRows.filter((e) => e.integrity === 'modified').length,
            missing: checks.filter((c) => c.payloadMissing).length,
            checkedAt: createdAt,
          }
          const risk =
            db.risk
              .filter((r) => r.investigationId === key)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
          const review: D.OfficerReview = {
            id: 'REV-' + id().slice(0, 8).toUpperCase(),
            investigationId: key,
            reviewerId: officer.id,
            decision,
            comment: comment.trim(),
            createdAt,
            runId: row.executionRun?.runId ?? null,
            revision: nextRevision,
            previousReviewId: latest?.id ?? null,
            correctionReason:
              decision === 'returned'
                ? options?.correctionReason?.trim() || comment.trim()
                : null,
            ...(options?.checklist ? { checklist: options.checklist } : {}),
            evidenceSnapshot: evSnapshot,
            riskAssessmentId: risk?.id ?? null,
          }
          db.reviews.push(review)
          const notifLabel: D.NotificationLabel =
            decision === 'approved'
              ? 'reviewApproved'
              : decision === 'returned'
                ? 'reviewReturned'
                : 'reviewRejected'
          db.notifications.push({
            id: `NOTICE-REV-DEC-${review.id}`,
            label: notifLabel,
            resource: { kind: 'investigation', id: key },
            read: false,
            recipientId: row.investigatorId,
            createdAt,
          })
          return review
        },
      )
    },
  },
  reports: {
    ...repository((db) => db.reports),
    overview: () =>
      readOperation('read', (db) => {
        const invMap = new Map(db.investigations.map((i) => [i.id, i]))
        const officerMap = new Map(db.officers.map((o) => [o.id, o]))
        const complaintMap = new Map(db.complaints.map((c) => [c.id, c]))
        const reviewMap = new Map(db.reviews.map((r) => [r.id, r]))
        const maxVer = new Map<string, number>()
        for (const rep of db.reports) {
          const v = rep.version ?? 1
          if (v > (maxVer.get(rep.investigationId) ?? 0)) {
            maxVer.set(rep.investigationId, v)
          }
        }
        return [...db.reports]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((report): D.ReportOverviewItem => {
            const inv = invMap.get(report.investigationId)
            const sourceReference = inv
              ? inv.scope.kind === 'complaint'
                ? complaintMap.get(inv.scope.complaintId)?.reference ??
                  inv.scope.complaintId
                : inv.scope.clusterId
              : report.investigationId
            const rev = report.reviewId ? reviewMap.get(report.reviewId) : null
            return {
              report,
              sourceReference,
              investigationStatus: inv?.status ?? 'queued',
              ownerName: inv
                ? officerMap.get(inv.investigatorId)?.name ?? inv.investigatorId
                : '—',
              reviewDecision: rev?.decision ?? null,
              isLatest:
                (report.version ?? 1) ===
                (maxVer.get(report.investigationId) ?? 1),
              isHistorical: !report.snapshot,
            }
          })
      }),
    generate: (invId, options, actor) =>
      mutate(
        actor,
        'read',
        'generate-report',
        'report',
        invId,
        (db, officer) => {
          // Analysts remain read-only for report generation.
          if (
            !allows(officer.role, 'investigate') &&
            !allows(officer.role, 'review')
          ) {
            throw new ServiceError('forbidden')
          }
          const inv = find(db.investigations, invId)
          if (!isInvestigationReviewEligible(inv)) {
            throw new ServiceError('conflict', { status: 'ineligible' }, invId)
          }
          const latestReview = latestReviewForInvestigation(db.reviews, invId)
          if (
            options.reportType === 'officer-reviewed' &&
            latestReview?.decision !== 'approved'
          ) {
            throw new ServiceError(
              'conflict',
              { review: 'approval_required' },
              invId,
            )
          }
          if (
            options.reportType === 'rejected-summary' &&
            latestReview?.decision !== 'rejected'
          ) {
            throw new ServiceError(
              'conflict',
              { review: 'rejection_required' },
              invId,
            )
          }
          const existing = db.reports.filter(
            (r) => r.investigationId === invId,
          )
          const version =
            existing.reduce((m, r) => Math.max(m, r.version ?? 1), 0) + 1
          const prev = existing.sort(
            (a, b) => (b.version ?? 1) - (a.version ?? 1),
          )[0]
          const reportId = `${invId}-REP-V${version}-${id().slice(0, 4).toUpperCase()}`
          const generatedAt = now()
          const useReview =
            options.reportType === 'officer-reviewed' ||
            options.reportType === 'rejected-summary'
              ? latestReview
              : null
          const { summary, snapshot } = buildReportSnapshot({
            db,
            investigation: inv,
            reportId,
            version,
            reportType: options.reportType,
            generatedAt,
            language: options.language,
            review: useReview,
          })
          const created: D.InvestigationReport = {
            id: reportId,
            investigationId: invId,
            reviewId:
              options.reportType === 'officer-reviewed' && latestReview
                ? latestReview.id
                : null,
            classification:
              options.reportType === 'officer-reviewed'
                ? 'officer-reviewed'
                : 'preliminary',
            summary,
            createdAt: generatedAt,
            version,
            reportType: options.reportType,
            runId: inv.executionRun?.runId ?? null,
            generatedBy: officer.id,
            language: options.language,
            previousReportId: prev?.id ?? null,
            snapshot,
            synthetic: true,
          }
          db.reports.push(created)
          return created
        },
      ),
  },
  audit: {
    list: (query, actor) =>
      readOperation(
        'read',
        (db) => {
          identify(db, actor, 'administer')
          return paginate(db.audit, query)
        },
        'administer',
      ),
    all: (actor) =>
      readOperation(
        'read',
        (db) => {
          identify(db, actor, 'administer')
          const officers: Record<string, string> = {}
          for (const row of db.officers) officers[row.id] = row.name
          return {
            events: [...db.audit].sort(
              (a, b) =>
                b.createdAt.localeCompare(a.createdAt) ||
                b.id.localeCompare(a.id),
            ),
            officers,
          }
        },
        'administer',
      ),
    detail: (eventId, actor) =>
      readOperation(
        'detail',
        (db) => {
          identify(db, actor, 'administer')
          const event = find(db.audit, eventId)
          const actorRecord = event.actorId
            ? db.officers.find((row) => row.id === event.actorId)
            : undefined
          let resourceExists = false
          let resourceRoute: string | null = null
          let resourceLabel: string | null = null
          const rid = event.resourceId
          if (rid) {
            if (event.resourceType === 'complaint') {
              const found = db.complaints.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/complaints/${encodeURIComponent(rid)}`
                resourceLabel = found.reference
              }
            } else if (event.resourceType === 'indicator') {
              const found = db.indicators.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/intelligence/indicators/${encodeURIComponent(rid)}`
                resourceLabel = found.normalized
              }
            } else if (event.resourceType === 'cluster') {
              const found = db.clusters.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/intelligence/correlation/${encodeURIComponent(rid)}`
                resourceLabel = found.id
              }
            } else if (
              event.resourceType === 'investigation' ||
              event.resourceType === 'execution'
            ) {
              const found = db.investigations.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/investigations/${encodeURIComponent(rid)}`
                resourceLabel = found.id
              }
            } else if (event.resourceType === 'evidence') {
              const found = db.evidence.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/evidence/${encodeURIComponent(rid)}`
                resourceLabel = found.fileName ?? found.id
              }
            } else if (event.resourceType === 'report') {
              const found = db.reports.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/reports/${encodeURIComponent(rid)}`
                resourceLabel = found.id
              }
            } else if (event.resourceType === 'review') {
              const found = db.reviews.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/reviews/${encodeURIComponent(found.investigationId)}`
                resourceLabel = found.investigationId
              }
            } else if (event.resourceType === 'officer') {
              const found = db.officers.find((row) => row.id === rid)
              if (found) {
                resourceExists = true
                resourceRoute = `/admin/officers/${encodeURIComponent(rid)}`
                resourceLabel = `${found.name} (${found.username})`
              }
            }
          }
          return {
            event,
            actorName: actorRecord?.name ?? null,
            resourceExists,
            resourceRoute,
            resourceLabel,
          }
        },
        'administer',
      ),
    logExport: async (format, recordCount, scopeSummary, actor) => {
      await simulate(
        await read((db, config) => {
          identify(db, actor, 'administer')
          return config
        }, true),
        'write',
      )
      await transact((db) => {
        const officer = identify(db, actor, 'administer')
        log(
          db,
          officer,
          `export-${format}`,
          'audit',
          null,
          'success',
          `Exported ${recordCount} filtered audit event(s) as ${format.toUpperCase()} (${scopeSummary}).`,
        )
      })
    },
  },
  notifications: {
    ...repository((db, officer) =>
      db.notifications
        .filter((row) => visibleNotification(row, officer))
        .map((row) => ({
          ...row,
          read: row.read || row.readBy?.includes(officer.id) === true,
          readBy: undefined,
        })),
    ),
    mark: async (key) => {
      await simulate(await read((_, config) => config), 'write')
      await transact((db) => {
        const officer = currentOfficer(db)
        const notice = find(
          db.notifications.filter((row) => visibleNotification(row, officer)),
          key,
        )
        markRead(notice, officer.id)
      })
    },
    markAll: async () => {
      await simulate(await read((_, config) => config), 'write')
      await transact((db) => {
        const officer = currentOfficer(db)
        for (const row of db.notifications)
          if (visibleNotification(row, officer)) markRead(row, officer.id)
      })
    },
    unread: () =>
      readOperation(
        'read',
        (db, _, officer) =>
          db.notifications.filter(
            (row) =>
              visibleNotification(row, officer) &&
              !row.read &&
              !row.readBy?.includes(officer.id),
          ).length,
      ),
  },
  dashboard: {
    summary: (filter) =>
      readOperation('read', (db, _, officer) =>
        buildDashboardSummary(db, officer, filter),
      ),
  },
  system: {
    list: () => readOperation('read', (db) => db.system),
    localAI: () => readOperation('read', (db) => find(db.system, 'local-ai')),
    diagnostics: async () => {
      await read((db) => currentOfficer(db, 'administer'), true)
      return collectSystemDiagnostics()
    },
  },
  prototype: {
    info: async () => {
      await read((db) => currentOfficer(db, 'administer'), true)
      return databaseInfo()
    },
    configure: async (config) => {
      validateConfig(config)
      await transact((db, current) => {
        const officer = currentOfficer(db, 'administer')
        log(
          db,
          officer,
          'configure',
          'prototype',
          null,
          'success',
          `Configured mock latency ${config.latencyMs}ms and scenario ${config.scenario}.`,
        )
        current.latencyMs = config.latencyMs
        current.scenario = config.scenario
      })
    },
    reset: async (action, confirmed) => {
      cancelAllActiveTimers()
      await reset(action, confirmed, (db) => {
        currentOfficer(db, 'administer')
      })
      cancelAllActiveTimers()
    },
  },
}
