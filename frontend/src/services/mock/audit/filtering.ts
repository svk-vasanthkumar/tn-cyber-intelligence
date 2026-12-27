import type { AuditEvent, OfficerRole } from '../../../types/domain/models'
import { toIstDateKey } from '../dashboard'

export type AuditSortKey = 'newest' | 'oldest' | 'action' | 'outcome'

export interface AuditFilterState {
  search: string
  actorId: string
  actorRole: OfficerRole | ''
  action: string
  resourceType: string
  outcome: AuditEvent['outcome'] | ''
  fromDate: string
  toDate: string
  sort: AuditSortKey
}

export interface AuditSummaryCounts {
  total: number
  success: number
  failed: number
  denied: number
  authActivity: number
  investigationActivity: number
  reviewActivity: number
  adminActivity: number
}

const ADMIN_RESOURCE_TYPES = new Set([
  'officer',
  'prototype',
  'audit',
  'system',
])

export function summarizeAuditEvents(
  events: readonly AuditEvent[],
): AuditSummaryCounts {
  let success = 0
  let failed = 0
  let denied = 0
  let authActivity = 0
  let investigationActivity = 0
  let reviewActivity = 0
  let adminActivity = 0

  for (const event of events) {
    if (event.outcome === 'success') success++
    else if (event.outcome === 'failed') failed++
    else if (event.outcome === 'denied') denied++

    if (event.resourceType === 'authentication') authActivity++
    else if (
      event.resourceType === 'investigation' ||
      event.resourceType === 'execution'
    ) {
      investigationActivity++
    } else if (event.resourceType === 'review') reviewActivity++
    else if (ADMIN_RESOURCE_TYPES.has(event.resourceType)) adminActivity++
  }

  return {
    total: events.length,
    success,
    failed,
    denied,
    authActivity,
    investigationActivity,
    reviewActivity,
    adminActivity,
  }
}

export function filterAndSortAuditEvents(
  events: readonly AuditEvent[],
  filters: AuditFilterState,
  actorNames?: ReadonlyMap<string, string>,
): AuditEvent[] {
  const needle = filters.search.trim().toLowerCase()
  const result = events.filter((event) => {
    if (filters.actorId && event.actorId !== filters.actorId) return false
    if (filters.actorRole && event.actorRole !== filters.actorRole) return false
    if (filters.action && event.action !== filters.action) return false
    if (filters.resourceType && event.resourceType !== filters.resourceType)
      return false
    if (filters.outcome && event.outcome !== filters.outcome) return false
    if (filters.fromDate || filters.toDate) {
      const key = toIstDateKey(event.createdAt)
      if (!key) return false
      if (filters.fromDate && key < filters.fromDate) return false
      if (filters.toDate && key > filters.toDate) return false
    }
    if (needle) {
      const actorName = event.actorId ? actorNames?.get(event.actorId) ?? '' : ''
      const haystack = [
        event.id,
        event.actorId ?? '',
        actorName,
        event.actorRole ?? '',
        event.action,
        event.resourceType,
        event.resourceId ?? '',
        event.outcome,
        event.description,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    return true
  })

  result.sort((a, b) => {
    if (filters.sort === 'oldest') {
      return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
    }
    if (filters.sort === 'action') {
      return a.action.localeCompare(b.action) || b.createdAt.localeCompare(a.createdAt)
    }
    if (filters.sort === 'outcome') {
      return a.outcome.localeCompare(b.outcome) || b.createdAt.localeCompare(a.createdAt)
    }
    return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
  })
  return result
}
