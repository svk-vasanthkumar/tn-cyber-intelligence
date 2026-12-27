import type {
  Complaint,
  ContextComplaintResult,
  DigitalIndicator,
  ExecutionScenario,
  IndicatorOccurrence,
  SpecialistObservation,
} from '../../../types/domain/models'
import { defangIndicator } from '../complaintValidation'
import { createObservation, createProvenance } from './provenance'

const CATEGORY_PATTERNS: Record<
  Exclude<ContextComplaintResult['preliminaryCategory'], 'other' | 'unknown'>,
  RegExp
> = {
  phishing: /phish|password|otp|kyc|கடவுச்சொல்|ஓடிபி/i,
  investment: /invest|profit|return|முதலீடு|mudhaleedu/i,
  payment: /upi|payment|refund|transfer|பணம்|panam/i,
}

const FLAG_PATTERNS: Record<ContextComplaintResult['flags'][number], RegExp> = {
  urgency: /urgent|immediately|today|உடனே|udane/i,
  credential_request: /share otp|enter password|otp|கடவுச்சொல்|ஓடிபி|account details/i,
  advance_fee: /advance fee|upfront|deposit|முன்பணம்|munpanam/i,
}

const CHANNEL_PATTERNS: Array<[string, RegExp]> = [
  ['phone_call', /call|caller|phone|அழைப்பு|call pannrom/i],
  ['sms_or_message', /message|sms|whatsapp|telegram|link|குறுஞ்செய்தி/i],
  ['email', /mail|email|@/i],
  ['website', /https?:\/\/|portal|website|link/i],
]

const PAYMENT_MECHANISMS: Array<[string, RegExp]> = [
  ['upi', /upi|@|gpay|paytm|phonepe/i],
  ['bank_transfer', /account|bank|neft|imps|rtgs|வங்கி/i],
  ['crypto_candidate', /\b0x[a-f0-9]{40}\b|\bbc1[a-z0-9]{10,}\b|crypto/i],
]

const ACTION_PATTERNS: Array<[string, RegExp]> = [
  ['share_credentials', /otp|password|account details|கடவுச்சொல்|ஓடிபி/i],
  ['click_link', /link|update kyc|claim|இணைப்பு/i],
  ['send_payment', /pay|transfer|deposit|fee|பணம்/i],
]

const BASE_LIMITATIONS = [
  'Offline deterministic simulation only; Ollama and external language models were not contacted.',
  'Multilingual Tamil and Tanglish keyword rules do not claim validated semantic accuracy.',
  'Preliminary pattern detection does not infer criminal intent, guilt or ownership.',
]

export function analyzeContextComplaints(params: {
  investigationId: string
  runId: string
  analyzedAt: string
  scenario: ExecutionScenario
  complaints: Complaint[]
  indicators: DigitalIndicator[]
  occurrences: IndicatorOccurrence[]
}): {
  complaints: ContextComplaintResult[]
  aggregatePatterns: string[]
  missingInformation: string[]
  observations: SpecialistObservation[]
  mode: 'mock' | 'fallback'
  fallbackReason: 'model_unavailable' | 'timeout' | null
} {
  const isFallback =
    params.scenario === 'ai-unavailable' || params.scenario === 'ai-timeout'
  const fallbackReason: 'model_unavailable' | 'timeout' | null =
    params.scenario === 'ai-unavailable'
      ? 'model_unavailable'
      : params.scenario === 'ai-timeout'
        ? 'timeout'
        : null
  const isInsufficient = params.scenario === 'insufficient-source'

  const indById = new Map(params.indicators.map((i) => [i.id, i]))
  const occByComplaint = new Map<string, IndicatorOccurrence[]>()
  for (const occ of params.occurrences) {
    const list = occByComplaint.get(occ.complaintId) ?? []
    list.push(occ)
    occByComplaint.set(occ.complaintId, list)
  }

  const aggregatePatterns = new Set<string>()
  const missingSet = new Set<string>()
  const allObservations: SpecialistObservation[] = []

  const results: ContextComplaintResult[] = params.complaints.map((complaint) => {
    const text = complaint.description
    const languageHint: ContextComplaintResult['languageHint'] = /[\u0b80-\u0bff]/.test(
      text,
    )
      ? 'Tamil/mixed'
      : 'English/other'

    const mode: ContextComplaintResult['mode'] = isInsufficient
      ? 'insufficient'
      : isFallback
        ? 'fallback'
        : 'mock'

    const preliminaryCategory =
      (Object.entries(CATEGORY_PATTERNS).find(([, re]) => re.test(text))?.[0] as
        | ContextComplaintResult['preliminaryCategory']
        | undefined) ?? 'unknown'

    const flags = (
      Object.entries(FLAG_PATTERNS) as Array<
        [ContextComplaintResult['flags'][number], RegExp]
      >
    )
      .filter(([, re]) => re.test(text))
      .map(([name]) => name)

    flags.forEach((f) => aggregatePatterns.add(f))

    // Fallback subset matches backend/app/agents/context.py:fallback():
    // Omits requestedActions/paymentMechanisms semantic enrichments when in fallback mode.
    const requestedActions =
      isFallback || isInsufficient
        ? []
        : ACTION_PATTERNS.filter(([, re]) => re.test(text)).map(([k]) => k)
    const mentionedChannels =
      isFallback || isInsufficient
        ? []
        : CHANNEL_PATTERNS.filter(([, re]) => re.test(text)).map(([k]) => k)
    const paymentMechanisms =
      isFallback || isInsufficient
        ? []
        : PAYMENT_MECHANISMS.filter(([, re]) => re.test(text)).map(([k]) => k)

    const complaintOccs = occByComplaint.get(complaint.id) ?? []
    const mentionedIndicators = complaintOccs
      .map((occ) => indById.get(occ.indicatorId)?.normalized ?? occ.value)
      .map(defangIndicator)
      .slice(0, 50)

    const supportingExcerpts = text
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 2)

    const missingInformation: string[] = []
    if (isInsufficient || text.trim().length < 25) {
      missingInformation.push('Narrative detail is insufficient for contextual enrichment.')
    }
    if (complaintOccs.length === 0) {
      missingInformation.push('No canonical indicators linked to this complaint narrative.')
    }
    if (isFallback) {
      missingInformation.push(
        'Extended semantic fields (requested actions, channels, payment mechanisms) are unavailable in deterministic fallback mode.',
      )
    }
    missingInformation.forEach((m) => missingSet.add(m))

    const summary = isInsufficient
      ? 'Insufficient source information for contextual analysis; no findings fabricated.'
      : isFallback
        ? `Deterministic fallback excerpt (${complaint.reference}): ${text.slice(0, 220)}`
        : `Simulated offline structured summary for ${complaint.reference}: preliminary category "${preliminaryCategory}" with ${flags.length} pattern flag(s) (${languageHint}).`

    const provenance = createProvenance({
      sourceType: 'complaint',
      sourceId: complaint.id,
      fixtureId: null,
      investigationId: params.investigationId,
      agent: 'context',
      runId: params.runId,
      analysisMethod: isFallback ? 'deterministic_fallback' : 'mock_structured',
      analyzedAt: params.analyzedAt,
      complaintIds: [complaint.id],
      indicatorIds: complaintOccs.map((o) => o.indicatorId),
    })

    const observations: SpecialistObservation[] = flags.map((flag) =>
      createObservation({
        id: `${params.investigationId}-CTX-${complaint.id}-${flag}`,
        investigationId: params.investigationId,
        runId: params.runId,
        agent: 'context',
        code: flag,
        category: 'contextual_pattern',
        severity: flag === 'credential_request' ? 'warning' : 'notice',
        titleKey: `specialists.flags.context.${flag}`,
        description: `Detected "${flag.replaceAll('_', ' ')}" wording pattern in original ${languageHint} narrative.`,
        excerpt: supportingExcerpts[0] ?? text.slice(0, 180),
        relatedComplaintIds: [complaint.id],
        relatedIndicatorIds: complaintOccs.map((o) => o.indicatorId),
        sourceReference: complaint.reference,
        limitations: BASE_LIMITATIONS,
        provenance,
      }),
    )
    allObservations.push(...observations)

    return {
      complaintId: complaint.id,
      complaintReference: complaint.reference,
      originalNarrative: text,
      languageHint,
      mode,
      fallbackReason,
      model: isFallback ? 'deterministic-fallback' : 'simulated-tn-cyber-ai',
      summary,
      preliminaryCategory,
      flags,
      mentionedIndicators,
      requestedActions,
      mentionedChannels,
      paymentMechanisms,
      supportingExcerpts,
      missingInformation,
      limitations: BASE_LIMITATIONS,
      inputTruncated: text.length > 1152,
      observations,
      provenance,
    }
  })

  return {
    complaints: results,
    aggregatePatterns: Array.from(aggregatePatterns).sort(),
    missingInformation: Array.from(missingSet),
    observations: allObservations,
    mode: isFallback ? 'fallback' : 'mock',
    fallbackReason,
  }
}
