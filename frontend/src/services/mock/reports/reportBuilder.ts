import type {
  AgentName,
  Db,
  Investigation,
  OfficerReview,
  ReportSnapshot,
  ReportType,
  SpecialistAgent,
} from '../../../types/domain/models'
import { defangIndicator } from '../complaintValidation'
import { latestReviewForInvestigation, resolveReviewState } from '../reviews/eligibility'

export const REPORT_SCHEMA_VERSION = '1.0.0-prototype'

export function buildReportSnapshot(params: {
  db: Db
  investigation: Investigation
  reportId: string
  version: number
  reportType: ReportType
  generatedAt: string
  language: 'en' | 'ta'
  review?: OfficerReview | null
}): { summary: string; snapshot: ReportSnapshot } {
  const { db, investigation } = params
  const invId = investigation.id

  const sourceComplaintIds = investigation.scopeSnapshot
    ? investigation.scopeSnapshot.complaintIds
    : investigation.scope.kind === 'complaint'
      ? [investigation.scope.complaintId]
      : db.clusters.find(
          (cl) =>
            investigation.scope.kind === 'cluster' &&
            cl.id === investigation.scope.clusterId,
        )?.complaintIds ?? []

  const complaints = db.complaints.filter((c) =>
    sourceComplaintIds.includes(c.id),
  )
  const sourceReference =
    investigation.scope.kind === 'complaint'
      ? complaints[0]?.reference ?? investigation.scope.complaintId
      : investigation.scope.clusterId

  const indicatorIds = investigation.scopeSnapshot
    ? investigation.scopeSnapshot.indicatorIds
    : Array.from(
        new Set(
          db.occurrences
            .filter((o) => sourceComplaintIds.includes(o.complaintId))
            .map((o) => o.indicatorId),
        ),
      )

  const clusterIds = db.clusters
    .filter(
      (cl) =>
        (investigation.scope.kind === 'cluster' &&
          cl.id === investigation.scope.clusterId) ||
        cl.complaintIds.some((cid) => sourceComplaintIds.includes(cid)),
    )
    .map((cl) => cl.id)

  const executions = db.executions.filter((e) => e.investigationId === invId)
  const specRecords = (db.specialistResults ?? []).filter(
    (r) => r.investigationId === invId,
  )
  const specialistAgents: SpecialistAgent[] = [
    'website',
    'domain',
    'payment',
    'context',
  ]
  const specialistSummary = specialistAgents.map((agent) => {
    const rec =
      specRecords
        .filter((r) => r.agent === agent)
        .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))[0] ?? null
    const exec = executions.find((e) => e.agent === agent)
    return {
      agent,
      availability:
        rec?.availability ??
        (exec?.status === 'skipped'
          ? 'skipped'
          : exec?.status === 'failed' || exec?.status === 'timeout'
            ? 'failed'
            : 'not_executed'),
      sourceCount: rec?.sourceCount ?? 0,
      observationCount: rec?.observationCount ?? 0,
      highlights: (rec?.observations ?? [])
        .slice(0, 3)
        .map((o) => `${o.code}: ${o.description}`),
    }
  })

  const risk =
    db.risk
      .filter((r) => r.investigationId === invId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null

  const evidence = db.evidence.filter((e) => e.investigationId === invId)
  const latestReview =
    params.review ?? latestReviewForInvestigation(db.reviews, invId)
  const reviewState = resolveReviewState(investigation, latestReview)
  const reviewer = latestReview
    ? db.officers.find((o) => o.id === latestReview.reviewerId)
    : undefined

  const levelText = risk?.level ?? 'unassessed'
  const summary =
    params.language === 'ta'
      ? `${indicatorIds.length} குறிகாட்டிகள், ${clusterIds.length} தொடர்புக் குழுக்கள், ${evidence.length} ஆதாரப் பதிவுகள். முதற்கட்ட இடர் நிலை: ${levelText}.`
      : `${indicatorIds.length} indicator(s), ${clusterIds.length} correlation cluster(s), ${evidence.length} synthetic evidence record(s). Provisional priority: ${levelText}.`

  const limitations = [
    'Hackathon prototype output generated from browser-stored synthetic data only.',
    'Provisional priority score does not establish criminal liability or authorize enforcement.',
    'SHA-256 digests reflect consistency relative to stored browser bytes, not legal chain of custody.',
    ...(risk?.limitations ?? []),
  ]

  const recommendations = latestReview
    ? `Officer decision recorded (${latestReview.decision}): see remarks above.`
    : 'No officer recommendation has been recorded yet.'

  const snapshot: ReportSnapshot = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    reportId: params.reportId,
    version: params.version,
    reportType: params.reportType,
    investigationId: invId,
    executionStatus: investigation.status,
    reviewStatus: reviewState,
    generatedAt: params.generatedAt,
    language: params.language,
    executiveSummary: summary,
    scopeSummary: {
      sourceKind: investigation.scope.kind,
      sourceReference: defangIndicator(sourceReference),
      complaintReferences: complaints.map((c) => c.reference),
      indicatorCount: indicatorIds.length,
      clusterIds,
    },
    agentOutcomes: executions.map((e) => ({
      agent: e.agent as AgentName,
      status: e.status,
      executionMode: e.executionMode,
      elapsedMs: e.elapsedMs,
    })),
    specialistSummary,
    riskSummary: {
      score: risk?.score ?? null,
      level: risk?.level ?? null,
      modelVersion: risk?.modelVersion ?? null,
      contributions: (risk?.contributions ?? []).map((c) => ({
        dimension: c.dimension,
        flagCode: c.flagCode,
        points: c.points,
      })),
      missing: risk?.missing ?? [],
    },
    evidenceManifest: evidence.map((ev) => ({
      id: ev.id,
      fileName: ev.fileName ?? `${ev.id}.txt`,
      artifactType: ev.artifactType ?? 'legacy',
      bytes: ev.bytes,
      sha256: ev.sha256,
      integrity: ev.integrity,
      collectedAt: ev.collectedAt,
    })),
    officerReview: latestReview
      ? {
          reviewerName: reviewer?.name ?? latestReview.reviewerId,
          decision: latestReview.decision,
          comment: latestReview.comment,
          timestamp: latestReview.createdAt,
          revision: latestReview.revision ?? 1,
        }
      : null,
    limitations: Array.from(new Set(limitations)),
    recommendations,
    disclaimer:
      'SYNTHETIC PROTOTYPE REPORT — Preliminary cyber intelligence record. Not an official police order, seal, or certified forensic report.',
  }

  return { summary, snapshot }
}
