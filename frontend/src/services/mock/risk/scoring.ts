import type {
  Complaint,
  RiskAssessment,
  RiskContribution,
  RiskDimension,
  SpecialistResultRecord,
} from '../../../types/domain/models'
import {
  BACKEND_RISK_WEIGHTS,
  classifyRiskScore,
  RISK_DIMENSIONS,
  RISK_INTERPRETATION,
  RISK_POLICY_VERSION,
} from './configuration'
import { extractRiskSignals } from './mapping'

export interface ComputedRiskOutput {
  assessment: RiskAssessment
  rawScore: number
  deduplicatedFlags: string[]
  capped: boolean
}

/**
 * Pure deterministic risk calculation mirroring backend/app/agents/risk.py:score().
 * - Global deduplication: each flag key contributes at most once.
 * - `correlation -> shared_indicator` is skipped if `shared_payment` was already counted.
 * - Each dimension is capped at 100; total score is capped at 100.
 */
export function computeRiskAssessment(params: {
  investigationId: string
  runId: string
  createdAt: string
  findingId: string
  specialistResults: SpecialistResultRecord[]
  hasCorrelationLinks: boolean
  complaints: Complaint[]
}): ComputedRiskOutput {
  const { signals, coveredDimensions, missing } = extractRiskSignals({
    specialistResults: params.specialistResults,
    hasCorrelationLinks: params.hasCorrelationLinks,
    complaints: params.complaints,
  })

  const dimensions: Record<RiskDimension, number | null> = {
    website: coveredDimensions.has('website') ? 0 : null,
    domain: coveredDimensions.has('domain') ? 0 : null,
    payment: coveredDimensions.has('payment') ? 0 : null,
    correlation: coveredDimensions.has('correlation') ? 0 : null,
    context: coveredDimensions.has('context') ? 0 : null,
  }

  const seen = new Set<string>()
  const deduplicatedFlags: string[] = []
  const contributions: RiskContribution[] = []
  let rawScore = 0

  for (const signal of signals) {
    if (!(signal.flagCode in BACKEND_RISK_WEIGHTS)) continue
    // Mirror backend rule: skip shared_indicator when shared_payment is already counted.
    if (signal.flagCode === 'shared_indicator' && seen.has('shared_payment')) {
      deduplicatedFlags.push('shared_indicator (superseded by shared_payment)')
      continue
    }
    if (seen.has(signal.flagCode)) {
      deduplicatedFlags.push(`${signal.flagCode} (duplicate skipped)`)
      continue
    }
    seen.add(signal.flagCode)
    const weight = BACKEND_RISK_WEIGHTS[signal.flagCode]
    rawScore += weight
    const prev = dimensions[signal.dimension] ?? 0
    const nextDim = Math.min(100, prev + weight)
    const applied = nextDim - prev
    dimensions[signal.dimension] = nextDim
    contributions.push({
      dimension: signal.dimension,
      flagCode: signal.flagCode,
      reason: signal.flagCode.replaceAll('_', ' '),
      weight,
      points: applied,
      reference: signal.reference,
      agent: signal.agent,
      observationId: signal.observationId,
      complaintIds: signal.complaintIds,
      indicatorIds: signal.indicatorIds,
    })
  }

  const sumDims = RISK_DIMENSIONS.reduce(
    (acc, dim) => acc + (dimensions[dim] ?? 0),
    0,
  )
  const finalScore = Math.min(100, sumDims)
  const covered = RISK_DIMENSIONS.filter((dim) => dimensions[dim] !== null)
  const missingFull = [
    ...missing,
    ...RISK_DIMENSIONS.filter((dim) => dimensions[dim] === null),
  ]

  const limitations = [
    'Preliminary automated priority score based on offline synthetic inputs; not a probability of fraud.',
    'Officer verification is required before any operational or enforcement action.',
    ...(covered.length < RISK_DIMENSIONS.length
      ? ['Score calculated from partial dimension coverage; missing dimensions cannot establish safety.']
      : []),
  ]

  const assessment: RiskAssessment = {
    id: `${params.investigationId}-RISK-${params.runId}`,
    investigationId: params.investigationId,
    score: finalScore,
    level: classifyRiskScore(finalScore),
    flags: contributions.map((c) => ({
      findingId: params.findingId,
      reason: c.reason,
      points: c.points,
    })),
    createdAt: params.createdAt,
    runId: params.runId,
    modelVersion: RISK_POLICY_VERSION,
    rawScore,
    capped: rawScore > finalScore,
    dimensions,
    contributions,
    coverage: covered,
    missing: missingFull,
    deduplicatedFlags,
    interpretation: RISK_INTERPRETATION,
    verificationStatus: 'preliminary_unverified',
    limitations,
  }

  return {
    assessment,
    rawScore,
    deduplicatedFlags,
    capped: rawScore > finalScore,
  }
}
