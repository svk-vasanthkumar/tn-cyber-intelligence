import type {
  Complaint,
  RiskDimension,
  SpecialistResultRecord,
} from '../../../types/domain/models'
import { BACKEND_RISK_WEIGHTS, CONTEXT_FLAG_PATTERNS } from './configuration'

export interface CandidateRiskSignal {
  dimension: RiskDimension
  flagCode: string
  agent: 'website' | 'domain' | 'payment' | 'correlation' | 'context'
  reference: string
  observationId?: string
  complaintIds: string[]
  indicatorIds: string[]
}

/**
 * Extracts ONLY backend-supported risk flag candidates from persisted specialist results,
 * correlation state and complaint descriptions. Unknown observation codes are never scored.
 */
export function extractRiskSignals(params: {
  specialistResults: SpecialistResultRecord[]
  hasCorrelationLinks: boolean
  complaints: Complaint[]
}): {
  signals: CandidateRiskSignal[]
  coveredDimensions: Set<RiskDimension>
  missing: string[]
} {
  const signals: CandidateRiskSignal[] = []
  const coveredDimensions = new Set<RiskDimension>()
  const missing: string[] = []

  const websiteRec = params.specialistResults.find((r) => r.agent === 'website')
  if (websiteRec?.website) {
    coveredDimensions.add('website')
    websiteRec.website.forEach((target, i) => {
      for (const unk of target.unknown) {
        missing.push(`/website/${i}: ${unk}`)
      }
      for (const flag of target.flags) {
        if (!(flag in BACKEND_RISK_WEIGHTS)) continue
        const obs = target.observations.find((o) => o.code === flag)
        signals.push({
          dimension: 'website',
          flagCode: flag,
          agent: 'website',
          reference: `/website/${i}/flags`,
          observationId: obs?.id,
          complaintIds: target.provenance.complaintIds,
          indicatorIds: [target.indicatorId],
        })
      }
    })
  }

  const domainRec = params.specialistResults.find((r) => r.agent === 'domain')
  if (domainRec?.domain) {
    coveredDimensions.add('domain')
    domainRec.domain.targets.forEach((target, i) => {
      for (const unk of target.unknown) {
        missing.push(`/domain/${i}: ${unk}`)
      }
      for (const flag of target.flags) {
        if (!(flag in BACKEND_RISK_WEIGHTS)) continue
        const obs = target.observations.find((o) => o.code === flag)
        signals.push({
          dimension: 'domain',
          flagCode: flag,
          agent: 'domain',
          reference: `/domain/${i}/flags`,
          observationId: obs?.id,
          complaintIds: target.relatedComplaintIds,
          indicatorIds: [target.indicatorId],
        })
      }
    })
  }

  const paymentRec = params.specialistResults.find((r) => r.agent === 'payment')
  if (paymentRec?.payment) {
    coveredDimensions.add('payment')
    for (const unk of paymentRec.payment.unknown) {
      missing.push(`/payment: ${unk}`)
    }
    for (const flag of paymentRec.payment.flags) {
      if (!(flag in BACKEND_RISK_WEIGHTS)) continue
      const obs = paymentRec.observations.find((o) => o.code === flag)
      signals.push({
        dimension: 'payment',
        flagCode: flag,
        agent: 'payment',
        reference: '/payment/flags',
        observationId: obs?.id,
        complaintIds: params.complaints.map((c) => c.id),
        indicatorIds: paymentRec.payment.identifiers
          .map((i) => i.indicatorId)
          .filter((id): id is string => Boolean(id)),
      })
    }
  }

  coveredDimensions.add('correlation')
  if (params.hasCorrelationLinks) {
    signals.push({
      dimension: 'correlation',
      flagCode: 'shared_indicator',
      agent: 'correlation',
      reference: '/correlation',
      complaintIds: params.complaints.map((c) => c.id),
      indicatorIds: [],
    })
  }

  if (params.complaints.length > 0) {
    coveredDimensions.add('context')
    for (const complaint of params.complaints) {
      for (const rule of CONTEXT_FLAG_PATTERNS) {
        if (rule.pattern.test(complaint.description)) {
          signals.push({
            dimension: 'context',
            flagCode: rule.flag,
            agent: 'context',
            reference: '/complaint/description',
            complaintIds: [complaint.id],
            indicatorIds: [],
          })
        }
      }
    }
  }

  return { signals, coveredDimensions, missing }
}
