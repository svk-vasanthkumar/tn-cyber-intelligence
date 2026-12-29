import type { BackendInvestigationResultsDto } from '../dto/investigationResults'

export interface ApiContextAnalysisSummary {
  readonly mode: 'ollama' | 'fallback' | 'unreported'
  readonly model: string | null
  readonly languageHint: string | null
  readonly inferenceMs: number | null
  readonly fallbackReason: string | null
  readonly inputTruncated: boolean
  readonly jsonValid: boolean | null
  readonly summary: string | null
  readonly category: string | null
  readonly flags: string[]
}

export interface ApiInvestigationResultsSummary {
  readonly failedAgents: string[]
  readonly complaintRef: string | null
  readonly indicatorCount: number | null
  readonly correlationCount: number | null
  readonly websiteCount: number | null
  readonly domainCount: number | null
  readonly hasPayment: boolean
  readonly paymentRiskPct: number | null
  readonly paymentRedFlagCount: number | null
  readonly websiteIntelIds: string[]
  readonly classificationIds: string[]
  readonly context: ApiContextAnalysisSummary | null
  readonly riskScore: number | null
  readonly riskLevel: string | null
  readonly evidenceCount: number | null
  readonly hasReport: boolean
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function mapContext(raw: unknown): ApiContextAnalysisSummary | null {
  const rec = asRecord(raw)
  if (!rec) return null
  const suggestion = asRecord(rec.suggestion)
  const mode =
    rec.mode === 'ollama' || rec.mode === 'fallback' ? rec.mode : 'unreported'
  return {
    mode,
    model: typeof rec.model === 'string' ? rec.model : null,
    languageHint: typeof rec.language_hint === 'string' ? rec.language_hint : null,
    inferenceMs:
      typeof rec.inference_ms === 'number' && Number.isFinite(rec.inference_ms)
        ? rec.inference_ms
        : null,
    fallbackReason:
      typeof rec.fallback_reason === 'string' ? rec.fallback_reason : null,
    inputTruncated: rec.input_truncated === true,
    jsonValid: typeof rec.json_valid === 'boolean' ? rec.json_valid : null,
    summary:
      suggestion && typeof suggestion.summary === 'string'
        ? suggestion.summary
        : null,
    category:
      suggestion && typeof suggestion.category === 'string'
        ? suggestion.category
        : null,
    flags: suggestion ? asStringArray(suggestion.flags) : [],
  }
}

export function mapBackendInvestigationResultsDto(
  raw: BackendInvestigationResultsDto,
): ApiInvestigationResultsSummary {
  const complaint = asRecord(raw.complaint)
  const risk = asRecord(raw.risk)
  const paymentRisk = asRecord(raw.payment_risk)
  return {
    failedAgents: asStringArray(raw.failed_agents),
    complaintRef:
      complaint && typeof complaint.complaint_ref === 'string'
        ? complaint.complaint_ref
        : null,
    indicatorCount: Array.isArray(raw.indicators) ? raw.indicators.length : null,
    correlationCount: Array.isArray(raw.correlation) ? raw.correlation.length : null,
    websiteCount: Array.isArray(raw.website) ? raw.website.length : null,
    domainCount: Array.isArray(raw.domain) ? raw.domain.length : null,
    hasPayment: asRecord(raw.payment) !== null,
    paymentRiskPct:
      paymentRisk && typeof paymentRisk.payment_risk_pct === 'number' && Number.isFinite(paymentRisk.payment_risk_pct)
        ? paymentRisk.payment_risk_pct
        : null,
    paymentRedFlagCount:
      paymentRisk && typeof paymentRisk.red_flag_count === 'number' && Number.isFinite(paymentRisk.red_flag_count)
        ? paymentRisk.red_flag_count
        : null,
    websiteIntelIds: asStringArray(raw.website_intel_ids),
    classificationIds: asStringArray(raw.classification_ids),
    context: mapContext(raw.context),
    riskScore:
      risk && typeof risk.score === 'number' && Number.isFinite(risk.score)
        ? risk.score
        : null,
    riskLevel:
      risk && typeof risk.level === 'string' ? risk.level : null,
    evidenceCount: Array.isArray(raw.evidence) ? raw.evidence.length : null,
    hasReport: raw.report !== undefined && raw.report !== null,
  }
}
