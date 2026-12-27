import * as D from '../../types/domain/models'
import { ServiceError } from '../contracts/service'
import { allows } from './permissions'

export const DASHBOARD_TIMEZONE = 'Asia/Kolkata' as const

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DASHBOARD_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const validPresets = new Set<D.DashboardDatePreset>([
  'all',
  'today',
  '7d',
  '30d',
  '90d',
  'custom',
])

const validStatuses = new Set<D.InvestigationStatus>([
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
])

const riskRank: Record<D.RiskLevel, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export function toIstDateKey(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return istDateFormatter.format(date)
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  )
}

export function shiftIstDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays))
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function counts<T>(items: T[], key: (row: T) => string): Record<string, number> {
  const groups = new Map<string, number>()
  for (const row of items) {
    const value = key(row)
    groups.set(value, (groups.get(value) ?? 0) + 1)
  }
  return Object.fromEntries(groups)
}

function sortObjectByKey(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => a.localeCompare(b)),
  )
}

function availableResults(record: D.Investigation) {
  return record.status === 'completed' || record.status === 'partial'
}

export function normalizeFilter(
  input?: D.DashboardFilter,
  now = new Date(),
): D.NormalizedDashboardFilter {
  const preset: D.DashboardDatePreset = input?.datePreset ?? 'all'
  if (!validPresets.has(preset)) {
    throw new ServiceError('validation', { datePreset: 'invalid' })
  }

  const today = toIstDateKey(now.toISOString())
  let fromDate: string | null = null
  let toDate: string | null = null

  if (preset === 'today') {
    fromDate = today
    toDate = today
  } else if (preset === '7d') {
    fromDate = shiftIstDateKey(today, -6)
    toDate = today
  } else if (preset === '30d') {
    fromDate = shiftIstDateKey(today, -29)
    toDate = today
  } else if (preset === '90d') {
    fromDate = shiftIstDateKey(today, -89)
    toDate = today
  } else if (preset === 'custom') {
    const rawFrom = input?.fromDate?.trim() || null
    const rawTo = input?.toDate?.trim() || null
    if (rawFrom && !isValidDateKey(rawFrom)) {
      throw new ServiceError('validation', { fromDate: 'invalid' })
    }
    if (rawTo && !isValidDateKey(rawTo)) {
      throw new ServiceError('validation', { toDate: 'invalid' })
    }
    if (rawFrom && rawTo && rawFrom > rawTo) {
      throw new ServiceError('validation', { dateRange: 'invalid' })
    }
    fromDate = rawFrom
    toDate = rawTo
  }

  const district = input?.district?.trim() || null

  let category: D.ComplaintCategory | 'unclassified' | null = null
  if (input?.category) {
    if (
      input.category !== 'unclassified' &&
      !D.categories.includes(input.category)
    ) {
      throw new ServiceError('validation', { category: 'invalid' })
    }
    category = input.category
  }

  let investigationStatus: D.InvestigationStatus | null = null
  if (input?.investigationStatus) {
    if (!validStatuses.has(input.investigationStatus)) {
      throw new ServiceError('validation', { investigationStatus: 'invalid' })
    }
    investigationStatus = input.investigationStatus
  }

  return {
    datePreset: preset,
    fromDate,
    toDate,
    district,
    category,
    investigationStatus,
  }
}

function inDateRange(
  iso: string,
  fromDate: string | null,
  toDate: string | null,
): boolean {
  if (!fromDate && !toDate) return true
  const key = toIstDateKey(iso)
  if (!key) return false
  if (fromDate && key < fromDate) return false
  if (toDate && key > toDate) return false
  return true
}

export function buildDashboardSummary(
  db: D.Db,
  officer: D.Officer,
  filter?: D.DashboardFilter,
  now = new Date(),
): D.DashboardSummary {
  const appliedFilter = normalizeFilter(filter, now)
  const { fromDate, toDate, district, category, investigationStatus } =
    appliedFilter
  const hasDateFilter = Boolean(fromDate || toDate)
  const hasComplaintFacet = Boolean(district || category)
  const hasAnyComplaintFilter = hasDateFilter || hasComplaintFacet

  const availableDistricts = Array.from(
    new Set(db.complaints.map((row) => row.district)),
  ).sort((a, b) => a.localeCompare(b))
  const availableCategories = Array.from(
    new Set(db.complaints.map((row) => row.category ?? 'unclassified')),
  ).sort((a, b) => a.localeCompare(b))

  const complaintMatchesFacet = (row: D.Complaint) =>
    (!district || row.district === district) &&
    (!category || (row.category ?? 'unclassified') === category)

  const filteredComplaints = db.complaints.filter(
    (row) =>
      complaintMatchesFacet(row) && inDateRange(row.createdAt, fromDate, toDate),
  )
  const filteredComplaintIds = new Set(filteredComplaints.map((row) => row.id))
  const facetComplaintIds = new Set(
    db.complaints.filter(complaintMatchesFacet).map((row) => row.id),
  )

  const clusterById = new Map(db.clusters.map((row) => [row.id, row]))
  const indicatorById = new Map(db.indicators.map((row) => [row.id, row]))

  const scopeMatchesFacet = (scope: D.InvestigationScope) => {
    if (!hasComplaintFacet) return true
    if (scope.kind === 'complaint') return facetComplaintIds.has(scope.complaintId)
    const cluster = clusterById.get(scope.clusterId)
    return cluster
      ? cluster.complaintIds.some((cid) => facetComplaintIds.has(cid))
      : false
  }

  const filteredInvestigations = db.investigations.filter(
    (row) =>
      inDateRange(row.createdAt, fromDate, toDate) &&
      scopeMatchesFacet(row.scope) &&
      (!investigationStatus || row.status === investigationStatus),
  )
  const filteredInvIds = new Set(filteredInvestigations.map((row) => row.id))

  const filteredOccurrences = hasAnyComplaintFilter
    ? db.occurrences.filter((row) => filteredComplaintIds.has(row.complaintId))
    : db.occurrences

  const linkedIndicatorIds = new Set(
    filteredOccurrences.map((row) => row.indicatorId),
  )
  const filteredIndicators = hasAnyComplaintFilter
    ? db.indicators.filter((row) => linkedIndicatorIds.has(row.id))
    : db.indicators

  const filteredClusters = hasAnyComplaintFilter
    ? db.clusters.filter((cluster) =>
        cluster.complaintIds.some((cid) => filteredComplaintIds.has(cid)),
      )
    : db.clusters

  const occStats = new Map<string, { count: number; complaints: Set<string> }>()
  for (const occ of filteredOccurrences) {
    const entry = occStats.get(occ.indicatorId) ?? {
      count: 0,
      complaints: new Set<string>(),
    }
    entry.count++
    entry.complaints.add(occ.complaintId)
    occStats.set(occ.indicatorId, entry)
  }

  const sharedIndicatorCount = Array.from(occStats.values()).filter(
    (stat) => stat.complaints.size >= 2,
  ).length

  const topIndicators: D.IndicatorFrequency[] = Array.from(occStats.entries())
    .map(([id, stat]) => {
      const indicator = indicatorById.get(id)
      if (!indicator) return null
      return {
        id: indicator.id,
        type: indicator.type,
        normalized: indicator.normalized,
        occurrenceCount: stat.count,
        complaintCount: stat.complaints.size,
      }
    })
    .filter((item): item is D.IndicatorFrequency => item !== null)
    .sort(
      (a, b) =>
        b.occurrenceCount - a.occurrenceCount ||
        b.complaintCount - a.complaintCount ||
        a.normalized.localeCompare(b.normalized),
    )
    .slice(0, 8)

  const largestClusters: D.ClusterSummary[] = filteredClusters
    .map((cluster) => ({
      id: cluster.id,
      complaintCount: cluster.complaintIds.length,
      indicatorCount: cluster.indicatorIds.length,
    }))
    .sort(
      (a, b) =>
        b.complaintCount - a.complaintCount ||
        b.indicatorCount - a.indicatorCount ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 8)

  const riskByInvId = new Map<string, D.RiskAssessment>()
  for (const row of db.risk) {
    if (!filteredInvIds.has(row.investigationId)) continue
    const prev = riskByInvId.get(row.investigationId)
    if (!prev || row.createdAt.localeCompare(prev.createdAt) > 0) {
      riskByInvId.set(row.investigationId, row)
    }
  }
  const filteredRisk = db.risk.filter((row) => filteredInvIds.has(row.investigationId))

  const filteredExecutions = db.executions.filter((row) =>
    filteredInvIds.has(row.investigationId),
  )
  const execById = new Map(filteredExecutions.map((row) => [row.id, row]))
  const execsByInv = new Map<string, D.AgentExecution[]>()
  for (const exec of filteredExecutions) {
    const list = execsByInv.get(exec.investigationId) ?? []
    list.push(exec)
    execsByInv.set(exec.investigationId, list)
  }

  const filteredFindings = db.findings.filter((row) => execById.has(row.executionId))
  const highRiskFindingsCount = filteredFindings.filter((finding) => {
    const exec = execById.get(finding.executionId)
    if (!exec) return false
    const risk = riskByInvId.get(exec.investigationId)
    return risk?.level === 'high' || risk?.level === 'critical'
  }).length

  const filteredEvidence = db.evidence.filter((row) =>
    filteredInvIds.has(row.investigationId),
  )
  const evidenceCountByInv = new Map<string, { total: number; modified: number; unchecked: number }>()
  for (const ev of filteredEvidence) {
    const entry = evidenceCountByInv.get(ev.investigationId) ?? {
      total: 0,
      modified: 0,
      unchecked: 0,
    }
    entry.total++
    if (ev.integrity === 'modified') entry.modified++
    if (ev.integrity === 'unchecked') entry.unchecked++
    evidenceCountByInv.set(ev.investigationId, entry)
  }

  const reviewedInvIds = new Set(db.reviews.map((row) => row.investigationId))
  const filteredReviews = db.reviews.filter(
    (row) =>
      filteredInvIds.has(row.investigationId) &&
      inDateRange(row.createdAt, fromDate, toDate),
  )
  const filteredReports = db.reports.filter((row) =>
    filteredInvIds.has(row.investigationId),
  )

  const canReview = allows(officer.role, 'review')
  const isAdmin = allows(officer.role, 'administer')

  const eligiblePendingInvestigations = canReview
    ? filteredInvestigations.filter(
        (row) =>
          availableResults(row) &&
          !reviewedInvIds.has(row.id) &&
          row.investigatorId !== officer.id,
      )
    : []

  const investigationsAwaitingReview = filteredInvestigations.filter(
    (row) => availableResults(row) && !reviewedInvIds.has(row.id),
  ).length

  const priorityReviewQueue: D.ReviewQueueItem[] = eligiblePendingInvestigations
    .map((inv) => {
      const risk = riskByInvId.get(inv.id)
      const ev = evidenceCountByInv.get(inv.id) ?? {
        total: 0,
        modified: 0,
        unchecked: 0,
      }
      return {
        investigationId: inv.id,
        scope: inv.scope,
        status: inv.status,
        investigatorId: inv.investigatorId,
        riskLevel: risk?.level ?? null,
        riskScore: risk?.score ?? null,
        evidenceCount: ev.total,
        evidenceModifiedCount: ev.modified,
        evidenceUncheckedCount: ev.unchecked,
        createdAt: inv.createdAt,
      }
    })
    .sort((a, b) => {
      const rankDiff =
        (b.riskLevel ? riskRank[b.riskLevel] : 0) -
        (a.riskLevel ? riskRank[a.riskLevel] : 0)
      if (rankDiff !== 0) return rankDiff
      const scoreDiff = (b.riskScore ?? -1) - (a.riskScore ?? -1)
      if (scoreDiff !== 0) return scoreDiff
      return a.createdAt.localeCompare(b.createdAt)
    })

  const pendingReviewByRisk = counts(
    priorityReviewQueue,
    (item) => item.riskLevel ?? 'unassessed',
  )
  const highRiskPendingReviews = priorityReviewQueue.filter(
    (item) => item.riskLevel === 'high' || item.riskLevel === 'critical',
  ).length

  const toInvSummary = (inv: D.Investigation): D.InvestigationSummaryItem => {
    const risk = riskByInvId.get(inv.id)
    const execs = execsByInv.get(inv.id) ?? []
    const ev = evidenceCountByInv.get(inv.id)
    return {
      id: inv.id,
      scope: inv.scope,
      status: inv.status,
      investigatorId: inv.investigatorId,
      riskLevel: risk?.level ?? null,
      riskScore: risk?.score ?? null,
      reviewed: reviewedInvIds.has(inv.id),
      evidenceCount: ev?.total ?? 0,
      completedAgents: execs.filter((item) => item.status === 'completed').length,
      totalAgents: execs.length,
      createdAt: inv.createdAt,
      updatedAt: inv.updatedAt,
    }
  }

  const ownedInvestigations = filteredInvestigations
    .filter((row) => row.investigatorId === officer.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toInvSummary)

  const recentComplaints = [...filteredComplaints]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)

  const recentEvidence = [...filteredEvidence]
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))
    .slice(0, 6)

  const evidenceIntegrityWarnings = filteredEvidence
    .filter((row) => row.integrity === 'modified')
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))
    .slice(0, 8)

  const recentFindings: D.FindingSummaryItem[] = filteredFindings
    .map((finding) => {
      const exec = execById.get(finding.executionId)
      if (!exec) return null
      const risk = riskByInvId.get(exec.investigationId)
      return {
        id: finding.id,
        investigationId: exec.investigationId,
        summary: finding.summary,
        source: finding.source,
        evidenceCount: finding.evidenceIds.length,
        riskLevel: risk?.level ?? null,
        riskScore: risk?.score ?? null,
        createdAt: exec.startedAt,
      }
    })
    .filter((item): item is D.FindingSummaryItem => item !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)

  const casesRequiringAttention: D.AttentionItem[] = [
    ...filteredEvidence
      .filter((ev) => ev.integrity === 'modified')
      .map((ev) => ({
        kind: 'evidence_modified' as const,
        id: ev.id,
        label: ev.investigationId,
        reference: ev.id,
        status: ev.integrity,
        createdAt: ev.collectedAt,
      })),
    ...filteredInvestigations
      .filter((inv) => inv.status === 'partial' || inv.status === 'failed')
      .map((inv) => ({
        kind: 'investigation_partial' as const,
        id: inv.id,
        label:
          inv.scope.kind === 'complaint'
            ? inv.scope.complaintId
            : inv.scope.clusterId,
        reference: inv.id,
        status: inv.status,
        createdAt: inv.updatedAt,
      })),
    ...filteredComplaints
      .filter((item) => item.status === 'pending')
      .map((item) => ({
        kind: 'complaint_pending' as const,
        id: item.id,
        label: item.district,
        reference: item.reference,
        status: item.status,
        createdAt: item.createdAt,
      })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  const recentReviews: D.ReviewSummaryItem[] = canReview
    ? [...filteredReviews]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8)
        .map(({ id, investigationId, reviewerId, decision, createdAt }) => ({
          id,
          investigationId,
          reviewerId,
          decision,
          createdAt,
        }))
    : []

  const filteredAudit = db.audit.filter((row) =>
    inDateRange(row.createdAt, fromDate, toDate),
  )

  const recentActivity = filteredAudit
    .filter(
      (row) =>
        row.outcome === 'success' &&
        (['complaint', 'investigation', 'report', 'evidence'].includes(
          row.resourceType,
        ) ||
          (row.resourceType === 'review' && canReview)),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)

  const adminStats: D.AdminDashboardStats | null = isAdmin
    ? {
        totalOfficers: db.officers.length,
        activeOfficers: db.officers.filter((row) => row.active).length,
        disabledOfficers: db.officers.filter((row) => !row.active).length,
        officersByRole: counts(db.officers, (row) => row.role),
        auditEventCount: filteredAudit.length,
        auditByOutcome: counts(filteredAudit, (row) => row.outcome),
        auditByAction: counts(filteredAudit, (row) => row.action),
        availableServices: db.system.filter((row) => row.status === 'available')
          .length,
        totalServices: db.system.length,
        systemServices: db.system,
        accountSummary: db.officers.map(
          ({ id, username, name, role, active }) => ({
            id,
            username,
            name,
            role,
            active,
          }),
        ),
        recentAuditEvents: [...filteredAudit]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 10),
        prototypeDb: {
          complaints: db.complaints.length,
          indicators: db.indicators.length,
          occurrences: db.occurrences.length,
          clusters: db.clusters.length,
          investigations: db.investigations.length,
          evidence: db.evidence.length,
          reviews: db.reviews.length,
          reports: db.reports.length,
          audit: db.audit.length,
          notifications: db.notifications.length,
        },
      }
    : null

  return {
    totalComplaints: filteredComplaints.length,
    totalIndicators: filteredIndicators.length,
    totalInvestigations: filteredInvestigations.length,
    pendingReviews: canReview ? eligiblePendingInvestigations.length : 0,
    evidenceCount: filteredEvidence.length,
    reportCount: filteredReports.length,
    byCategory: counts(
      filteredComplaints,
      (row) => row.category ?? 'unclassified',
    ),
    byDistrict: counts(filteredComplaints, (row) => row.district),
    byDate: sortObjectByKey(
      counts(filteredComplaints, (row) => toIstDateKey(row.createdAt)),
    ),
    byStatus: counts(filteredInvestigations, (row) => row.status),
    byRisk: counts(filteredRisk, (row) => row.level),
    recentActivity,
    generatedAt: now.toISOString(),
    timezone: DASHBOARD_TIMEZONE,
    appliedFilter,
    availableDistricts,
    availableCategories,
    complaintsByStatus: counts(filteredComplaints, (row) => row.status),
    pendingExtractionCount: filteredComplaints.filter(
      (row) => row.status === 'pending',
    ).length,
    assignedComplaints: null,
    indicatorOccurrences: filteredOccurrences.length,
    indicatorsByType: counts(filteredIndicators, (row) => row.type),
    clusterCount: filteredClusters.length,
    sharedIndicatorCount,
    topIndicators,
    largestClusters,
    ownedInvestigationsCount: ownedInvestigations.length,
    activeInvestigationsCount: filteredInvestigations.filter(
      (row) => row.status === 'queued' || row.status === 'running',
    ).length,
    completedOrPartialCount: filteredInvestigations.filter((row) =>
      availableResults(row),
    ).length,
    investigationsAwaitingReview,
    withRiskAssessmentCount: riskByInvId.size,
    highRiskFindingsCount,
    byAgentStatus: counts(filteredExecutions, (row) => row.status),
    ownedInvestigations: ownedInvestigations.slice(0, 8),
    recentComplaints,
    recentEvidence,
    recentFindings,
    casesRequiringAttention,
    evidenceByIntegrity: counts(filteredEvidence, (row) => row.integrity),
    evidenceIntegrityWarnings,
    eligiblePendingReviews: eligiblePendingInvestigations.length,
    highRiskPendingReviews,
    totalReviews: canReview ? filteredReviews.length : 0,
    approvedReviews: canReview
      ? filteredReviews.filter((row) => row.decision === 'approved').length
      : 0,
    returnedReviews: canReview
      ? filteredReviews.filter((row) => row.decision === 'returned').length
      : 0,
    reviewDecisionDistribution: canReview
      ? counts(filteredReviews, (row) => row.decision)
      : {},
    pendingReviewByRisk: canReview ? pendingReviewByRisk : {},
    reviewActivityByDate: canReview
      ? sortObjectByKey(
          counts(filteredReviews, (row) => toIstDateKey(row.createdAt)),
        )
      : {},
    priorityReviewQueue: canReview ? priorityReviewQueue.slice(0, 8) : [],
    recentReviews,
    adminStats,
  }
}
