import type { validateAuditPage, validateDashboard } from '../dto/administration'

export type AuditEvent = ReturnType<typeof mapAuditEvent>

export function mapAuditEvent(row: ReturnType<typeof validateAuditPage>[number]) {
  return { id: row.id, actor: row.actor, action: row.action, target: row.target, createdAt: row.created_at }
}

export function mapDashboard(row: ReturnType<typeof validateDashboard>) {
  return {
    totalComplaints: row.total_complaints,
    pending: row.pending,
    processed: row.processed,
    totalIndicators: row.total_indicators,
    indicatorTypes: row.indicator_types,
    investigations: row.investigations,
    totalInvestigations: Object.values(row.investigations).reduce((total, n) => total + n, 0),
    active: row.active,
    completed: row.completed,
    failed: row.failed,
    reviewQueue: row.review_queue,
    riskLevels: row.risk_levels,
    agents: row.agents,
    evidenceTypes: row.evidence_types,
    evidenceBytes: row.evidence_bytes,
    categories: row.categories,
    complaintTrend: row.complaint_trend,
    investigationTrend: row.investigation_trend,
    database: row.database,
    ollama: row.ollama,
  }
}
