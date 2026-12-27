import type { AuditEvent } from '../../../types/domain/models'
import { ServiceError } from '../../contracts/service'
import { sanitizeSpreadsheetCell } from '../../../features/complaints/utils/export'

export const MAX_AUDIT_EXPORT_ROWS = 5000

const SENSITIVE_FIELD_PATTERN = /password|secret|token|hash|salt|credential/i

function csvCell(raw: string): string {
  const safe = sanitizeSpreadsheetCell(raw)
  if (/[",\r\n]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  return safe
}

function safeDescription(raw: string): string {
  return SENSITIVE_FIELD_PATTERN.test(raw)
    ? '[redacted sensitive text]'
    : raw
}

export interface ExportableAuditRow {
  eventId: string
  createdAtIso: string
  timezone: 'Asia/Kolkata'
  actorId: string
  actorName: string
  actorRole: string
  action: string
  resourceType: string
  resourceId: string
  outcome: AuditEvent['outcome']
  summary: string
  synthetic: true
}

export function buildExportableAuditRows(
  events: readonly AuditEvent[],
  actorNames: ReadonlyMap<string, string>,
): ExportableAuditRow[] {
  if (events.length > MAX_AUDIT_EXPORT_ROWS) {
    throw new ServiceError('validation', { export: 'limitExceeded' })
  }
  return events.map((event) => ({
    eventId: event.id,
    createdAtIso: event.createdAt,
    timezone: 'Asia/Kolkata',
    actorId: event.actorId ?? 'system',
    actorName: event.actorId ? actorNames.get(event.actorId) ?? event.actorId : 'System / Anonymous',
    actorRole: event.actorRole ?? 'none',
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId ?? '',
    outcome: event.outcome,
    summary: safeDescription(event.description),
    synthetic: true,
  }))
}

export function buildAuditCsv(
  events: readonly AuditEvent[],
  actorNames: ReadonlyMap<string, string>,
): string {
  const rows = buildExportableAuditRows(events, actorNames)
  const headers = [
    'event_id',
    'created_at_iso',
    'timezone',
    'actor_id',
    'actor_name',
    'actor_role',
    'action',
    'resource_type',
    'resource_id',
    'outcome',
    'summary',
    'synthetic',
  ]
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) =>
      [
        row.eventId,
        row.createdAtIso,
        row.timezone,
        row.actorId,
        row.actorName,
        row.actorRole,
        row.action,
        row.resourceType,
        row.resourceId,
        row.outcome,
        row.summary,
        String(row.synthetic),
      ]
        .map(csvCell)
        .join(','),
    ),
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function buildAuditJson(
  events: readonly AuditEvent[],
  actorNames: ReadonlyMap<string, string>,
  scopeSummary: string,
): string {
  const rows = buildExportableAuditRows(events, actorNames)
  return JSON.stringify(
    {
      schemaVersion: '1.0.0',
      synthetic: true,
      notice:
        'Hackathon prototype synthetic audit export. Not a certified or tamper-proof security log.',
      exportedAt: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
      scope: scopeSummary,
      recordCount: rows.length,
      events: rows,
    },
    null,
    2,
  )
}

export function downloadTextFile(
  content: string,
  mimeType: string,
  fileName: string,
) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
