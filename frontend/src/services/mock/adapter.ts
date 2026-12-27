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
  if (!allows(officer.role, permission)) throw new ServiceError('forbidden')
  return {
    id: officer.id,
    username: officer.username,
    name: officer.name,
    role: officer.role,
    active: officer.active,
  }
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
      outcome === 'success'
        ? 'Mock operation completed.'
        : 'Mock operation rejected.',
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
  const fields: Record<string, string> = {}
  const reference =
    typeof input.reference === 'string' ? input.reference.trim() : ''
  if (!reference || reference.length > 100) fields.reference = 'invalid'
  if (
    typeof input.description !== 'string' ||
    input.description.trim().length < 10 ||
    input.description.length > 50000
  )
    fields.description = 'invalid'
  if (
    typeof input.district !== 'string' ||
    !input.district.trim() ||
    input.district.length > 100
  )
    fields.district = 'invalid'
  if (input.category !== null && !D.categories.includes(input.category))
    fields.category = 'invalid'
  if (!['manual', 'synthetic', 'import'].includes(input.source))
    fields.source = 'invalid'
  if (!['en', 'ta', 'tanglish'].includes(input.language))
    fields.language = 'invalid'
  if (Object.keys(fields).length) throw new ServiceError('validation', fields)
  return {
    reference,
    description: input.description,
    district: input.district.trim(),
    category: input.category,
    source: input.source,
    language: input.language,
  }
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
function officerInput(input: OfficerInput): OfficerInput {
  const username = input.username.trim().toLowerCase()
  const name = input.name.trim()
  if (
    !/^[a-z0-9_]{3,50}$/.test(username) ||
    !name ||
    name.length > 100 ||
    !['administrator', 'investigator', 'reviewer', 'analyst'].includes(
      input.role,
    ) ||
    typeof input.active !== 'boolean'
  ) {
    throw new ServiceError('validation')
  }
  return { username, name, role: input.role, active: input.active }
}
function counts<T>(items: T[], key: (row: T) => string) {
  const groups = new Map<string, number>()
  for (const row of items) {
    const value = key(row)
    groups.set(value, (groups.get(value) ?? 0) + 1)
  }
  return Object.fromEntries(groups)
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
        session = await read((db) => verifyDemo(db, username, password), true)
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
    ...repository(
      (db) =>
        db.officers.map(({ id, username, name, role, active }) => ({
          id,
          username,
          name,
          role,
          active,
        })),
      'administer',
    ),
    create: (input, actor) =>
      mutate(actor, 'administer', 'create', 'officer', null, (db) => {
        const data = officerInput(input)
        if (db.officers.some((row) => row.username === data.username))
          throw new ServiceError('conflict', { username: 'duplicate' })
        const item = { ...data, id: id() }
        db.officers.push(item)
        return item
      }),
    setActive: (key, active, actor) =>
      mutate(actor, 'administer', 'set-active', 'officer', key, (db) => {
        if (typeof active !== 'boolean') throw new ServiceError('validation')
        const row = find(db.officers, key)
        row.active = active
        return row
      }),
  },
  complaints: {
    ...repository((db) => db.complaints),
    create: (input, actor) =>
      mutate(actor, 'investigate', 'create', 'complaint', null, (db) => {
        const data = complaint(input)
        duplicateReference(db, data.reference)
        const item: D.Complaint = {
          ...data,
          id: id(),
          status: 'pending',
          createdAt: now(),
        }
        db.complaints.push(item)
        return item
      }),
    update: (key, input, actor) =>
      mutate(actor, 'investigate', 'update', 'complaint', key, (db) => {
        const record = find(db.complaints, key)
        const data = complaint(input)
        duplicateReference(db, data.reference, key)
        if (
          record.description !== data.description &&
          (db.occurrences.some((row) => row.complaintId === key) ||
            db.investigations.some(
              (row) =>
                row.scope.kind === 'complaint' && row.scope.complaintId === key,
            ))
        )
          throw new ServiceError('conflict', undefined, key)
        Object.assign(record, data)
        return record
      }),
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
    occurrences: (key) =>
      readOperation('detail', (db) => {
        find(db.complaints, key)
        return db.occurrences.filter((row) => row.complaintId === key)
      }),
  },
  correlation: {
    ...repository((db) => db.clusters),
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
    start: (scope, actor) =>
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
          )
            throw new ServiceError('validation')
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
          const timestamp = now()
          const row: D.Investigation = {
            id: id(),
            scope: checked,
            status: 'queued',
            investigatorId: officer.id,
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          db.investigations.push(row)
          return row
        },
      ),
    cancel: (key, actor) =>
      mutate(actor, 'investigate', 'cancel', 'investigation', key, (db) => {
        const row = find(db.investigations, key)
        if (row.status !== 'queued' && row.status !== 'running')
          throw new ServiceError('conflict', undefined, key)
        row.status = 'cancelled'
        row.updatedAt = now()
        for (const execution of db.executions)
          if (
            execution.investigationId === key &&
            execution.status === 'running'
          )
            execution.status = 'cancelled'
        return row
      }),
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
  },
  risk: repository((db) => db.risk),
  evidence: {
    ...repository((db) => db.evidence),
    async verify(key, actor) {
      const input = await readOperation('detail', (db) =>
        evidenceInput(db, key),
      )
      const check = await integrity(input.record, input.text)
      await mutate(actor, 'read', 'verify', 'evidence', key, (db) => {
        const current = evidenceInput(db, key)
        if (
          current.text !== input.text ||
          current.record.sha256 !== input.record.sha256 ||
          current.record.bytes !== input.record.bytes
        )
          throw new ServiceError('conflict')
        current.record.integrity = check.intact ? 'verified' : 'modified'
        return current.record
      })
      return check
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
    async decide(key, decision, comment, actor) {
      const assets =
        decision === 'approved'
          ? await readOperation('read', (db) =>
              db.evidence
                .filter((item) => item.investigationId === key)
                .map((item) => evidenceInput(db, item.id)),
            )
          : []
      const valid = await Promise.all(
        assets.map((item) => integrity(item.record, item.text)),
      )
      return mutate(
        actor,
        'review',
        'decide',
        'investigation',
        key,
        (db, officer) => {
          const row = find(db.investigations, key)
          if (row.investigatorId === officer.id)
            throw new ServiceError('forbidden')
          if (
            !availableResults(row) ||
            db.reviews.some((review) => review.investigationId === key)
          )
            throw new ServiceError('conflict', undefined, key)
          if (
            !['approved', 'returned'].includes(decision) ||
            typeof comment !== 'string' ||
            !comment.trim() ||
            comment.length > 2000
          )
            throw new ServiceError('validation')
          if (
            decision === 'approved' &&
            (!assets.length ||
              valid.some((result) => !result.intact) ||
              db.evidence.filter((item) => item.investigationId === key)
                .length !== assets.length ||
              assets.some((item) => {
                const current = evidenceInput(db, item.record.id)
                return (
                  current.text !== item.text ||
                  current.record.sha256 !== item.record.sha256 ||
                  current.record.bytes !== item.record.bytes
                )
              }))
          )
            throw new ServiceError('conflict', undefined, key)
          const review = {
            id: id(),
            investigationId: key,
            reviewerId: officer.id,
            decision,
            comment: comment.trim(),
            createdAt: now(),
          }
          db.reviews.push(review)
          const report = db.reports.find((item) => item.investigationId === key)
          if (report) {
            report.reviewId = review.id
            report.classification = 'officer-reviewed'
          }
          return review
        },
      )
    },
  },
  reports: repository((db) => db.reports),
  audit: {
    list: (query, actor) =>
      readOperation('read', (db) => {
        identify(db, actor, 'administer')
        return paginate(db.audit, query)
      }),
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
    summary: () =>
      readOperation('read', (db, _, officer) => ({
        totalComplaints: db.complaints.length,
        totalIndicators: db.indicators.length,
        totalInvestigations: db.investigations.length,
        pendingReviews: allows(officer.role, 'review')
          ? db.investigations.filter(
              (row) =>
                availableResults(row) &&
                !db.reviews.some((review) => review.investigationId === row.id),
            ).length
          : 0,
        evidenceCount: db.evidence.length,
        reportCount: db.reports.length,
        byCategory: counts(
          db.complaints,
          (row) => row.category ?? 'unclassified',
        ),
        byDistrict: counts(db.complaints, (row) => row.district),
        byDate: counts(db.complaints, (row) => row.createdAt.slice(0, 10)),
        byStatus: counts(db.investigations, (row) => row.status),
        byRisk: counts(db.risk, (row) => row.level),
        recentActivity: db.audit
          .filter(
            (row) =>
              row.outcome === 'success' &&
              (['complaint', 'investigation', 'report', 'evidence'].includes(
                row.resourceType,
              ) ||
                (row.resourceType === 'review' &&
                  allows(officer.role, 'review'))),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 8),
      })),
  },
  system: {
    list: () => readOperation('read', (db) => db.system),
    localAI: () => readOperation('read', (db) => find(db.system, 'local-ai')),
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
        log(db, officer, 'configure', 'prototype', null, 'success')
        current.latencyMs = config.latencyMs
        current.scenario = config.scenario
      })
    },
    reset: (action, confirmed) =>
      reset(action, confirmed, (db) => {
        currentOfficer(db, 'administer')
      }),
  },
}
