import type {
  ApiContextObservation,
  ApiDomainObservation,
  ApiPaymentObservation,
  ApiPaymentRedFlag,
  ApiPaymentRiskSummary,
  ApiSpecialistBundle,
  ApiWebsiteObservation,
} from '../dto/specialists'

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

function asStringRecord(value: unknown): Record<string, string> {
  const rec = asRecord(value)
  if (!rec) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

function asNumberRecord(value: unknown): Record<string, number> {
  const rec = asRecord(value)
  if (!rec) return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  }
  return out
}

function mapWebsite(raw: unknown): ApiWebsiteObservation | null {
  const rec = asRecord(raw)
  if (!rec || typeof rec.normalized_url !== 'string') return null
  return {
    source: typeof rec.source === 'string' ? rec.source : 'submitted URL',
    timestamp: typeof rec.timestamp === 'string' ? rec.timestamp : null,
    normalizedUrl: rec.normalized_url,
    host: typeof rec.host === 'string' ? rec.host : '',
    https: rec.https === true,
    tlsVerified: null,
    keywords: asStringArray(rec.keywords),
    metadata: asStringRecord(rec.metadata),
    forms: typeof rec.forms === 'number' && Number.isFinite(rec.forms) ? rec.forms : 0,
    flags: asStringArray(rec.flags),
    unknown: asStringArray(rec.unknown),
    htmlSha256: typeof rec.html_sha256 === 'string' ? rec.html_sha256 : null,
  }
}

function mapDomain(raw: unknown): ApiDomainObservation | null {
  const rec = asRecord(raw)
  if (!rec || typeof rec.host !== 'string') return null
  return {
    source: typeof rec.source === 'string' ? rec.source : 'submitted fixture',
    timestamp: typeof rec.timestamp === 'string' ? rec.timestamp : null,
    host: rec.host,
    parentEstimate: typeof rec.parent_estimate === 'string' ? rec.parent_estimate : null,
    subdomain: typeof rec.subdomain === 'string' ? rec.subdomain : null,
    ageDays: typeof rec.age_days === 'number' && Number.isFinite(rec.age_days) ? rec.age_days : null,
    nameservers: asStringArray(rec.nameservers),
    addresses: asStringRecord(rec.addresses),
    aliases: asStringArray(rec.aliases),
    asn: typeof rec.asn === 'number' && Number.isInteger(rec.asn) ? rec.asn : null,
    hosting: typeof rec.hosting === 'string' ? rec.hosting : null,
    flags: asStringArray(rec.flags),
    unknown: asStringArray(rec.unknown),
  }
}

function formatEvidenceValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
      .join('; ')
  }
  return String(value)
}

function mapPaymentRisk(raw: unknown): ApiPaymentRiskSummary | null {
  const rec = asRecord(raw)
  if (!rec) return null
  const flagsRaw = Array.isArray(rec.red_flags) ? rec.red_flags : []
  const redFlags: ApiPaymentRedFlag[] = flagsRaw
    .map((item) => {
      const f = asRecord(item)
      if (!f) return null
      const code = typeof f.flag === 'string' ? f.flag : typeof f.code === 'string' ? f.code : null
      if (!code) return null
      return {
        code,
        reason: typeof f.reason === 'string' ? f.reason : typeof f.label === 'string' ? f.label : code,
        weight: typeof f.weight === 'number' && Number.isFinite(f.weight) ? f.weight : 0,
        evidence: formatEvidenceValue(f.evidence),
      }
    })
    .filter((f): f is ApiPaymentRedFlag => f !== null)
  const rawPct =
    typeof rec.payment_risk_pct === 'number' && Number.isFinite(rec.payment_risk_pct)
      ? rec.payment_risk_pct
      : 0
  return {
    paymentModes: asStringArray(rec.payment_modes),
    gatewayDomains: asStringArray(rec.gateway_domains),
    beneficiaryVisibility:
      typeof rec.beneficiary_visibility === 'string' ? rec.beneficiary_visibility : 'unknown',
    beneficiaries: asStringArray(rec.beneficiaries),
    anonymousPayment: rec.anonymous_payment === true,
    suspiciousPayment: rec.suspicious_payment === true,
    gatewayVerificationStatus:
      typeof rec.illegal_or_unauthorised_gateway === 'string'
        ? rec.illegal_or_unauthorised_gateway
        : 'Requires Verification',
    redFlags,
    redFlagCount:
      typeof rec.red_flag_count === 'number' && Number.isFinite(rec.red_flag_count)
        ? rec.red_flag_count
        : redFlags.length,
    applicableCriteria:
      typeof rec.applicable_criteria === 'number' && Number.isFinite(rec.applicable_criteria)
        ? rec.applicable_criteria
        : 16,
    paymentRiskPct: rawPct,
    paymentRiskLevel:
      typeof rec.payment_risk_level === 'string' ? rec.payment_risk_level : 'Unknown',
    scoringConfigVersion:
      typeof rec.scoring_config_version === 'string' ? rec.scoring_config_version : null,
    reasons: asStringArray(rec.reasons),
    humanVerificationStatus:
      typeof rec.human_verification_status === 'string' ? rec.human_verification_status : 'pending',
    unknown: asStringArray(rec.unknown),
    interpretation: typeof rec.interpretation === 'string' ? rec.interpretation : null,
  }
}

function mapPayment(raw: unknown): ApiPaymentObservation | null {
  const rec = asRecord(raw)
  if (!rec) return null
  return {
    source: typeof rec.source === 'string' ? rec.source : 'submitted text/QR',
    timestamp: typeof rec.timestamp === 'string' ? rec.timestamp : null,
    identifiers: asStringRecord(rec.identifiers),
    occurrences: asNumberRecord(rec.occurrences),
    walletChecks: asStringRecord(rec.wallet_checks),
    keywords: asStringArray(rec.keywords),
    uriCount: typeof rec.uri_count === 'number' && Number.isFinite(rec.uri_count) ? rec.uri_count : 0,
    shared: asStringArray(rec.shared),
    flags: asStringArray(rec.flags),
    unknown: asStringArray(rec.unknown),
    paymentMethods: asStringArray(rec.payment_methods),
    gatewayDomains: asStringArray(rec.gateway_domains),
    beneficiaries: asStringArray(rec.beneficiaries),
    observedEvidence: asStringArray(rec.observed_evidence),
    suspectedFindings: asStringArray(rec.suspected_findings),
    accountVerified: null,
  }
}

function mapContext(raw: unknown): ApiContextObservation | null {
  const rec = asRecord(raw)
  if (!rec) return null
  const sug = asRecord(rec.suggestion)
  const mode = rec.mode === 'ollama' || rec.mode === 'fallback' ? rec.mode : 'unreported'
  return {
    mode,
    model: typeof rec.model === 'string' ? rec.model : null,
    languageHint: typeof rec.language_hint === 'string' ? rec.language_hint : null,
    inferenceMs:
      typeof rec.inference_ms === 'number' && Number.isFinite(rec.inference_ms)
        ? rec.inference_ms
        : null,
    fallbackReason: typeof rec.fallback_reason === 'string' ? rec.fallback_reason : null,
    inputTruncated: rec.input_truncated === true,
    jsonValid: typeof rec.json_valid === 'boolean' ? rec.json_valid : null,
    summary: sug && typeof sug.summary === 'string' ? sug.summary : null,
    category: sug && typeof sug.category === 'string' ? sug.category : null,
    indicators: sug ? asStringArray(sug.indicators) : [],
    flags: sug ? asStringArray(sug.flags) : [],
  }
}

export function mapSpecialistBundleFromResults(
  rawResults: Record<string, unknown>,
): ApiSpecialistBundle {
  const complaint = asRecord(rawResults.complaint)
  const websites = Array.isArray(rawResults.website)
    ? rawResults.website.map(mapWebsite).filter((w): w is ApiWebsiteObservation => w !== null)
    : null
  const domains = Array.isArray(rawResults.domain)
    ? rawResults.domain.map(mapDomain).filter((d): d is ApiDomainObservation => d !== null)
    : null
  const payment = mapPayment(rawResults.payment)
  const paymentRisk = mapPaymentRisk(rawResults.payment_risk)
  const context = mapContext(rawResults.context)
  return {
    complaintRef: complaint && typeof complaint.complaint_ref === 'string' ? complaint.complaint_ref : null,
    complaintDescription: complaint && typeof complaint.description === 'string' ? complaint.description : null,
    websites,
    domains,
    payment,
    paymentRisk,
    context,
    riskRaw: rawResults.risk ?? null,
    evidenceIds: asStringArray(rawResults.evidence),
    websiteIntelIds: asStringArray(rawResults.website_intel_ids),
    classificationIds: asStringArray(rawResults.classification_ids),
    failedAgents: asStringArray(rawResults.failed_agents),
  }
}
