import type * as D from '../../types/domain/models'

export const INVESTIGATION_LIMITS = {
  titleMax: 160,
  objectiveMax: 2000,
  cancellationReasonMax: 500,
} as const

export const INVESTIGATION_PRIORITIES: readonly D.InvestigationPriority[] = [
  'standard',
  'elevated',
  'urgent',
]

export function validateInvestigationConfig(
  config?: D.InvestigationConfigInput,
): Record<string, string> {
  const fields: Record<string, string> = {}
  if (!config) return fields
  if (config.title !== undefined) {
    if (
      typeof config.title !== 'string' ||
      config.title.trim().length > INVESTIGATION_LIMITS.titleMax
    ) {
      fields.title = 'maxLength'
    }
  }
  if (config.objective !== undefined) {
    if (
      typeof config.objective !== 'string' ||
      config.objective.trim().length > INVESTIGATION_LIMITS.objectiveMax
    ) {
      fields.objective = 'maxLength'
    }
  }
  if (
    config.priority !== undefined &&
    !INVESTIGATION_PRIORITIES.includes(config.priority)
  ) {
    fields.priority = 'invalid'
  }
  return fields
}

export function sameInvestigationScope(
  a: D.InvestigationScope,
  b: D.InvestigationScope,
): boolean {
  if (a.kind !== b.kind) return false
  return a.kind === 'complaint' && b.kind === 'complaint'
    ? a.complaintId === b.complaintId
    : a.kind === 'cluster' && b.kind === 'cluster'
      ? a.clusterId === b.clusterId
      : false
}

export function isActiveInvestigationStatus(
  status: D.InvestigationStatus,
): boolean {
  return status === 'queued' || status === 'running'
}

export function buildScopeSnapshot(
  db: D.Db,
  scope: D.InvestigationScope,
  capturedAt: string,
): D.InvestigationScopeSnapshot {
  if (scope.kind === 'complaint') {
    const indicatorIds = Array.from(
      new Set(
        db.occurrences
          .filter((occ) => occ.complaintId === scope.complaintId)
          .map((occ) => occ.indicatorId),
      ),
    ).sort((a, b) => a.localeCompare(b))
    return {
      capturedAt,
      sourceKind: 'complaint',
      sourceId: scope.complaintId,
      complaintIds: [scope.complaintId],
      indicatorIds,
    }
  }
  const cluster = db.clusters.find((row) => row.id === scope.clusterId)
  return {
    capturedAt,
    sourceKind: 'cluster',
    sourceId: scope.clusterId,
    complaintIds: cluster
      ? [...cluster.complaintIds].sort((a, b) => a.localeCompare(b))
      : [],
    indicatorIds: cluster
      ? [...cluster.indicatorIds].sort((a, b) => a.localeCompare(b))
      : [],
  }
}
