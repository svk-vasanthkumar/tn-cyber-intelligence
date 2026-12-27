import type {
  Complaint,
  DigitalIndicator,
  IndicatorOccurrence,
  PaymentIdentifierDetail,
  PaymentResultPayload,
  SpecialistObservation,
} from '../../../types/domain/models'
import { defangIndicator } from '../complaintValidation'
import { PAYMENT_KEYWORDS_PATTERN } from '../workflowDefinition'
import { createObservation, createProvenance } from './provenance'

const KNOWN_UPI_PROVIDERS = new Set([
  'upi',
  'ybl',
  'ibl',
  'axl',
  'paytm',
  'okaxis',
  'okhdfcbank',
  'okicici',
  'oksbi',
  'apl',
  'sbi',
  'icici',
  'hdfcbank',
  'axisbank',
])

const BASE_LIMITATIONS = [
  'Payment ownership, account holder identity and transaction activity have not been verified.',
  'No UPI verification requests, banking lookups or blockchain queries were executed.',
  'Cryptocurrency addresses are syntax candidates only, not confirmed wallets.',
]

function excerptAround(text: string, needle: string): string {
  const lower = text.toLowerCase()
  const idx = lower.indexOf(needle.toLowerCase())
  if (idx < 0) return text.slice(0, 180)
  const start = Math.max(0, idx - 40)
  const end = Math.min(text.length, idx + needle.length + 80)
  return text.slice(start, end).trim()
}

export function analyzePaymentSignals(params: {
  investigationId: string
  runId: string
  analyzedAt: string
  complaints: Complaint[]
  paymentIndicators: DigitalIndicator[]
  occurrences: IndicatorOccurrence[]
  globalOccurrenceComplaintCounts: Map<string, number>
}): {
  payload: PaymentResultPayload
  observations: SpecialistObservation[]
} {
  const flags = new Set<string>()
  const combinedText = params.complaints.map((c) => c.description).join('\n')
  const keywordHits = new Set<string>()
  const globalMatches = combinedText.match(
    new RegExp(PAYMENT_KEYWORDS_PATTERN.source, 'gi'),
  )
  if (globalMatches) {
    globalMatches.forEach((m) => keywordHits.add(m.toLowerCase()))
  }

  const uris = combinedText.match(/upi:\/\/pay\?[^\s<>]+/gi) ?? []
  for (const uri of uris) {
    try {
      const parsed = new URL(uri)
      if (!parsed.searchParams.get('pa')) flags.add('invalid_payment_uri')
    } catch {
      flags.add('invalid_payment_uri')
    }
  }

  const occsByInd = new Map<string, IndicatorOccurrence[]>()
  for (const occ of params.occurrences) {
    const list = occsByInd.get(occ.indicatorId) ?? []
    list.push(occ)
    occsByInd.set(occ.indicatorId, list)
  }

  const complaintById = new Map(params.complaints.map((c) => [c.id, c]))
  const sharedHandles: string[] = []
  const identifiers: PaymentIdentifierDetail[] = params.paymentIndicators.map(
    (ind) => {
      const occs = occsByInd.get(ind.id) ?? []
      const complaintIds = Array.from(new Set(occs.map((o) => o.complaintId)))
      const globalCount =
        params.globalOccurrenceComplaintCounts.get(ind.id) ?? complaintIds.length
      const sharedAcrossComplaints = globalCount >= 2
      if (sharedAcrossComplaints) {
        sharedHandles.push(ind.normalized)
        flags.add('shared_payment')
      }
      if (occs.length > 1) flags.add('repeated_mention')

      const providerHint =
        ind.type === 'upi'
          ? (() => {
              const handle = ind.normalized.split('@')[1]?.toLowerCase() ?? ''
              return KNOWN_UPI_PROVIDERS.has(handle) ? handle : 'unknown'
            })()
          : ind.type === 'bitcoin_candidate'
            ? 'bitcoin_candidate'
            : 'ethereum_candidate'

      const checksumStatus =
        ind.type === 'upi' ? null : 'unchecked candidate (offline syntax only)'

      const supportingExcerpts = occs
        .map((occ) => {
          const c = complaintById.get(occ.complaintId)
          return c ? excerptAround(c.description, occ.value) : occ.value
        })
        .slice(0, 3)

      return {
        indicatorId: ind.id,
        value: defangIndicator(ind.normalized),
        kind: ind.type as PaymentIdentifierDetail['kind'],
        providerHint,
        occurrenceCount: occs.length,
        complaintIds,
        sharedAcrossComplaints,
        checksumStatus,
        supportingExcerpts,
      }
    },
  )

  if (keywordHits.has('advance fee')) flags.add('advance_fee')

  const observations: SpecialistObservation[] = []
  const complaintIdsAll = params.complaints.map((c) => c.id)
  const indIdsAll = params.paymentIndicators.map((i) => i.id)
  const baseProvenance = createProvenance({
    sourceType: 'derived_observation',
    sourceId: params.investigationId,
    fixtureId: null,
    investigationId: params.investigationId,
    agent: 'payment',
    runId: params.runId,
    analysisMethod: 'deterministic_rule',
    analyzedAt: params.analyzedAt,
    complaintIds: complaintIdsAll,
    indicatorIds: indIdsAll,
  })

  if (sharedHandles.length > 0) {
    observations.push(
      createObservation({
        id: `${params.investigationId}-PAY-shared`,
        investigationId: params.investigationId,
        runId: params.runId,
        agent: 'payment',
        code: 'shared_payment',
        category: 'correlation',
        severity: 'warning',
        titleKey: 'specialists.flags.payment.shared_payment',
        description: `${sharedHandles.length} payment identifier(s) appear across multiple complaints in the database.`,
        excerpt: sharedHandles.slice(0, 2).map(defangIndicator).join(', '),
        relatedComplaintIds: complaintIdsAll,
        relatedIndicatorIds: indIdsAll,
        sourceReference: 'canonical_occurrences',
        limitations: BASE_LIMITATIONS,
        provenance: baseProvenance,
      }),
    )
  }
  if (flags.has('advance_fee')) {
    observations.push(
      createObservation({
        id: `${params.investigationId}-PAY-advance`,
        investigationId: params.investigationId,
        runId: params.runId,
        agent: 'payment',
        code: 'advance_fee',
        category: 'pattern',
        severity: 'warning',
        titleKey: 'specialists.flags.payment.advance_fee',
        description: 'Complaint narrative contains advance-fee payment wording.',
        excerpt: excerptAround(combinedText, 'advance fee'),
        relatedComplaintIds: complaintIdsAll,
        relatedIndicatorIds: indIdsAll,
        sourceReference: 'complaint_narrative',
        limitations: BASE_LIMITATIONS,
        provenance: baseProvenance,
      }),
    )
  }
  if (identifiers.some((i) => i.kind !== 'upi')) {
    observations.push(
      createObservation({
        id: `${params.investigationId}-PAY-crypto`,
        investigationId: params.investigationId,
        runId: params.runId,
        agent: 'payment',
        code: 'crypto_candidate',
        category: 'syntax',
        severity: 'notice',
        titleKey: 'specialists.flags.payment.crypto_candidate',
        description:
          'Cryptocurrency address syntax candidate detected; not verified as an active wallet or linked to any owner.',
        excerpt: identifiers
          .filter((i) => i.kind !== 'upi')
          .slice(0, 2)
          .map((i) => i.value)
          .join(', '),
        relatedComplaintIds: complaintIdsAll,
        relatedIndicatorIds: indIdsAll,
        sourceReference: 'canonical_occurrences',
        limitations: BASE_LIMITATIONS,
        provenance: baseProvenance,
      }),
    )
  }
  if (uris.length > 0 && flags.has('invalid_payment_uri')) {
    observations.push(
      createObservation({
        id: `${params.investigationId}-PAY-uri`,
        investigationId: params.investigationId,
        runId: params.runId,
        agent: 'payment',
        code: 'invalid_payment_uri',
        category: 'syntax',
        severity: 'notice',
        titleKey: 'specialists.flags.payment.invalid_payment_uri',
        description: 'One or more upi://pay URIs lacked a valid payee parameter.',
        excerpt: uris[0]?.slice(0, 140) ?? null,
        relatedComplaintIds: complaintIdsAll,
        relatedIndicatorIds: indIdsAll,
        sourceReference: 'complaint_narrative',
        limitations: BASE_LIMITATIONS,
        provenance: baseProvenance,
      }),
    )
  }

  return {
    payload: {
      identifiers,
      keywords: Array.from(keywordHits).sort(),
      uriCount: uris.length,
      flags: Array.from(flags).sort(),
      sharedHandles: sharedHandles.map(defangIndicator),
      accountVerified: null,
      unknown: ['account ownership', 'transaction status', 'bank holder identity'],
      limitations: BASE_LIMITATIONS,
    },
    observations,
  }
}
