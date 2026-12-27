import type { RiskDimension, RiskLevel } from '../../../types/domain/models'

/**
 * Exact weights and thresholds verified from backend/app/agents/risk.py (Policy).
 * Do not modify without updating backend parity documentation.
 */
export const BACKEND_RISK_WEIGHTS: Readonly<Record<string, number>> = {
  http_only: 5,
  ip_host: 10,
  userinfo: 20,
  punycode: 8,
  deep_host: 5,
  encoded: 4,
  long_url: 3,
  url_keywords: 6,
  external_action: 15,
  meta_refresh: 5,
  script_redirect_hint: 8,
  recent_registration: 15,
  advance_fee: 18,
  shared_payment: 25,
  invalid_payment_uri: 8,
  shared_indicator: 15,
  urgency: 8,
  credential_request: 20,
}

export const BACKEND_RISK_THRESHOLDS: readonly [number, number, number] = [
  25, 50, 75,
]

export const RISK_DIMENSIONS: readonly RiskDimension[] = [
  'website',
  'domain',
  'payment',
  'correlation',
  'context',
]

export const RISK_POLICY_VERSION = 'mvp-1-backend-parity'

export const RISK_INTERPRETATION =
  'Provisional review priority only. Missing evidence cannot establish safety. Score is not a probability of fraud.'

export function classifyRiskScore(score: number): RiskLevel {
  const hits = BACKEND_RISK_THRESHOLDS.filter((t) => score >= t).length
  return (['low', 'medium', 'high', 'critical'] as const)[hits]
}

export const CONTEXT_FLAG_PATTERNS: ReadonlyArray<{
  flag: 'urgency' | 'credential_request'
  pattern: RegExp
}> = [
  { flag: 'urgency', pattern: /urgent|immediately|உடனே/i },
  {
    flag: 'credential_request',
    pattern: /share otp|enter password|கடவுச்சொல்/i,
  },
]
