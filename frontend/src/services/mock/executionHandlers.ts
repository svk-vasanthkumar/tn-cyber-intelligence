import type {
  AgentExecutionMode,
  AgentName,
  AgentStatus,
  Complaint,
  Db,
  DigitalIndicator,
  ExecutionScenario,
  IndicatorOccurrence,
  Investigation,
  SpecialistResultRecord,
} from '../../types/domain/models'
import { defangIndicator } from './complaintValidation'
import { PAYMENT_KEYWORDS_PATTERN, WORKFLOW_AGENT_MAP } from './workflowDefinition'
import { analyzeWebsiteTargets } from './specialists/website'
import { analyzeDomainTargets } from './specialists/domain'
import { analyzePaymentSignals } from './specialists/payment'
import { analyzeContextComplaints } from './specialists/context'

export interface SimulationContext {
  investigation: Investigation
  complaints: Complaint[]
  indicators: DigitalIndicator[]
  occurrences: IndicatorOccurrence[]
  complaintIdsByIndicator: Map<string, string[]>
  globalOccurrenceComplaintCounts: Map<string, number>
  occurrenceCount: number
  sharedIndicatorCount: number
  linkedClusterIds: string[]
  hasUrl: boolean
  hasHost: boolean
  hasPaymentSignal: boolean
  combinedText: string
  scenario: ExecutionScenario
}

export interface SimulatedAgentOutcome {
  status: Extract<AgentStatus, 'completed' | 'failed' | 'timeout' | 'skipped'>
  attempts: number
  executionMode: AgentExecutionMode
  fallbackReason: string | null
  skipReason: string | null
  errorMessage: string | null
  summary: string
  inputCount: number
  outputCategory: string
  warnings: string[]
  deferredNotice?: string
  specialistResult?: SpecialistResultRecord
}

export function buildSimulationContext(
  db: Db,
  investigation: Investigation,
  scenario: ExecutionScenario,
): SimulationContext {
  const sourceComplaintIds = investigation.scopeSnapshot
    ? investigation.scopeSnapshot.complaintIds
    : investigation.scope.kind === 'complaint'
      ? [investigation.scope.complaintId]
      : db.clusters.find(
          (cl) =>
            investigation.scope.kind === 'cluster' &&
            cl.id === investigation.scope.clusterId,
        )?.complaintIds ?? []
  const complaintSet = new Set(sourceComplaintIds)
  const complaints = db.complaints.filter((row) => complaintSet.has(row.id))

  const occs = db.occurrences.filter((occ) => complaintSet.has(occ.complaintId))
  const indIdSet = new Set<string>(
    investigation.scopeSnapshot
      ? investigation.scopeSnapshot.indicatorIds
      : occs.map((o) => o.indicatorId),
  )
  const indicators = db.indicators.filter((ind) => indIdSet.has(ind.id))

  const globalComplaintByInd = new Map<string, Set<string>>()
  const complaintIdsByIndicator = new Map<string, string[]>()
  for (const occ of occs) {
    const list = complaintIdsByIndicator.get(occ.indicatorId) ?? []
    if (!list.includes(occ.complaintId)) list.push(occ.complaintId)
    complaintIdsByIndicator.set(occ.indicatorId, list)
  }
  for (const occ of db.occurrences) {
    if (!indIdSet.has(occ.indicatorId)) continue
    const set = globalComplaintByInd.get(occ.indicatorId) ?? new Set<string>()
    set.add(occ.complaintId)
    globalComplaintByInd.set(occ.indicatorId, set)
  }
  const globalOccurrenceComplaintCounts = new Map<string, number>()
  for (const [indId, set] of globalComplaintByInd.entries()) {
    globalOccurrenceComplaintCounts.set(indId, set.size)
  }
  const sharedIndicatorCount = Array.from(globalComplaintByInd.values()).filter(
    (set) => set.size >= 2,
  ).length

  const linkedClusterIds = db.clusters
    .filter(
      (cl) =>
        (investigation.scope.kind === 'cluster' &&
          cl.id === investigation.scope.clusterId) ||
        cl.complaintIds.some((cid) => complaintSet.has(cid)),
    )
    .map((cl) => cl.id)

  const combinedText = complaints.map((c) => c.description).join('\n')
  const hasUrl = indicators.some((ind) => ind.type === 'url')
  const hasHost = indicators.some(
    (ind) => ind.type === 'domain' || ind.type === 'ip_address',
  )
  const hasPaymentSignal =
    indicators.some(
      (ind) =>
        ind.type === 'upi' ||
        ind.type === 'bitcoin_candidate' ||
        ind.type === 'ethereum_candidate',
    ) || PAYMENT_KEYWORDS_PATTERN.test(combinedText)

  return {
    investigation,
    complaints,
    indicators,
    occurrences: occs,
    complaintIdsByIndicator,
    globalOccurrenceComplaintCounts,
    occurrenceCount: occs.length,
    sharedIndicatorCount,
    linkedClusterIds,
    hasUrl,
    hasHost,
    hasPaymentSignal,
    combinedText,
    scenario,
  }
}

export function shouldSkipAgent(
  agent: AgentName,
  ctx: SimulationContext,
): string | null {
  if (agent === 'website') {
    if (ctx.scenario === 'insufficient-source') {
      return 'insufficient_source_data'
    }
    return ctx.hasUrl ? null : 'no_url_indicators'
  }
  if (agent === 'domain') {
    if (ctx.scenario === 'insufficient-source') {
      return 'insufficient_source_data'
    }
    return ctx.hasHost ? null : 'no_host_indicators'
  }
  if (agent === 'payment') {
    if (ctx.scenario === 'insufficient-source') {
      return 'insufficient_source_data'
    }
    return ctx.hasPaymentSignal ? null : 'no_payment_signals'
  }
  return null
}

/**
 * Deterministic read-only handler for each verified backend agent.
 * Does NOT contact Ollama, websites, DNS/WHOIS, or payment systems.
 * Does NOT mutate complaints, indicators, clusters, risk, evidence, reviews, or reports.
 */
export function runSimulatedAgent(
  agent: AgentName,
  ctx: SimulationContext,
  options?: {
    runId?: string
    analyzedAt?: string
    htmlHashes?: Map<string, string>
  },
): SimulatedAgentOutcome {
  const def = WORKFLOW_AGENT_MAP[agent]
  const runId = options?.runId ?? ctx.investigation.executionRun?.runId ?? 'RUN-LOCAL'
  const analyzedAt = options?.analyzedAt ?? new Date().toISOString()
  const skipReason = shouldSkipAgent(agent, ctx)
  if (skipReason) {
    return {
      status: 'skipped',
      attempts: 0,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason,
      errorMessage: null,
      summary: `Skipped (${skipReason.replaceAll('_', ' ')}) based on read-only scope snapshot.`,
      inputCount: ctx.indicators.length,
      outputCategory: def.outputCategory,
      warnings: [],
    }
  }

  const warnings: string[] = []
  const urls = ctx.indicators.filter((i) => i.type === 'url')
  const hosts = ctx.indicators.filter(
    (i) => i.type === 'domain' || i.type === 'ip_address',
  )
  const paymentIds = ctx.indicators.filter(
    (i) =>
      i.type === 'upi' ||
      i.type === 'bitcoin_candidate' ||
      i.type === 'ethereum_candidate',
  )

  if (agent === 'complaint') {
    const districts = new Set(ctx.complaints.map((c) => c.district)).size
    const langs = new Set(ctx.complaints.map((c) => c.language))
    if (ctx.scenario === 'insufficient-source') {
      warnings.push('Limited narrative context available in simulated scenario.')
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Validated read-only intake snapshot: ${ctx.complaints.length} complaint(s) across ${districts} district(s) (${Array.from(langs).join(', ') || 'none'}).`,
      inputCount: ctx.complaints.length,
      outputCategory: def.outputCategory,
      warnings,
    }
  }

  if (agent === 'indicators') {
    if (ctx.scenario === 'terminal-failure') {
      return {
        status: 'failed',
        attempts: 1,
        executionMode: 'deterministic',
        fallbackReason: null,
        skipReason: null,
        errorMessage:
          'Simulated terminal extraction failure (mirrors backend indicators -> END transition).',
        summary:
          'Required indicator extraction step failed in simulation. Dependent downstream agents were skipped.',
        inputCount: ctx.complaints.length,
        outputCategory: def.outputCategory,
        warnings: ['Investigation terminated as failed after required step failure.'],
      }
    }
    if (ctx.scenario === 'insufficient-source' || ctx.indicators.length === 0) {
      warnings.push('Insufficient source indicators available; no values fabricated.')
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Reviewed ${ctx.indicators.length} canonical indicator(s) and ${ctx.occurrenceCount} stored occurrence(s) without modifying complaint records.`,
      inputCount: ctx.complaints.length,
      outputCategory: def.outputCategory,
      warnings,
    }
  }

  if (agent === 'correlation') {
    if (ctx.scenario === 'recoverable-failure') {
      return {
        status: 'failed',
        attempts: 1,
        executionMode: 'deterministic',
        fallbackReason: null,
        skipReason: null,
        errorMessage:
          'Simulated recoverable correlation step failure. Downstream workflow continued to partial completion.',
        summary:
          'Correlation lookup failed in simulation; remaining eligible agents continued.',
        inputCount: ctx.indicators.length,
        outputCategory: def.outputCategory,
        warnings: ['Recoverable step failure recorded; final status will be partial.'],
      }
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Inspected ${ctx.sharedIndicatorCount} shared indicator(s) linking ${ctx.linkedClusterIds.length} existing cluster(s). Associations are preliminary.`,
      inputCount: ctx.indicators.length,
      outputCategory: def.outputCategory,
      warnings,
    }
  }

  if (agent === 'website') {
    if (urls.length > 50) warnings.push('URL count exceeds backend limit of 50 (website_limit).')
    const websiteTargets = analyzeWebsiteTargets({
      investigationId: ctx.investigation.id,
      runId,
      analyzedAt,
      urlIndicators: urls,
      complaints: ctx.complaints,
      complaintIdsByIndicator: ctx.complaintIdsByIndicator,
      htmlHashes: options?.htmlHashes,
    })
    const allObs = websiteTargets.flatMap((t) => t.observations)
    const withFixture = websiteTargets.filter((t) => t.fixtureAvailable).length
    const specialistResult: SpecialistResultRecord = {
      id: `${ctx.investigation.id}-website-${runId}`,
      investigationId: ctx.investigation.id,
      runId,
      agent: 'website',
      availability: withFixture > 0 ? 'available' : 'insufficient',
      analysisMode: 'deterministic',
      fallbackReason: null,
      analyzedAt,
      sourceCount: websiteTargets.length,
      observationCount: allObs.length,
      limitations: [
        'Offline synthetic HTML fixtures only; no live website or TLS checks performed.',
      ],
      observations: allObs,
      website: websiteTargets,
    }
    const sample = urls
      .slice(0, 2)
      .map((u) => defangIndicator(u.normalized))
      .join(', ')
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Inspected ${websiteTargets.length} synthetic URL target(s) (${withFixture} with HTML fixture, ${allObs.length} observation(s)): ${sample}. No live website accessed.`,
      inputCount: urls.length,
      outputCategory: def.outputCategory,
      warnings,
      specialistResult,
    }
  }

  if (agent === 'domain') {
    if (hosts.length > 50) warnings.push('Host count exceeds backend limit of 50 (domain_limit).')
    const domainAnalysis = analyzeDomainTargets({
      investigationId: ctx.investigation.id,
      runId,
      analyzedAt,
      hostIndicators: hosts,
      complaints: ctx.complaints,
      complaintIdsByIndicator: ctx.complaintIdsByIndicator,
    })
    const allObs = domainAnalysis.targets.flatMap((t) => t.observations)
    const withFixture = domainAnalysis.targets.filter((t) => t.fixtureAvailable).length
    const specialistResult: SpecialistResultRecord = {
      id: `${ctx.investigation.id}-domain-${runId}`,
      investigationId: ctx.investigation.id,
      runId,
      agent: 'domain',
      availability: withFixture > 0 ? 'available' : 'insufficient',
      analysisMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      analyzedAt,
      sourceCount: domainAnalysis.targets.length,
      observationCount: allObs.length,
      limitations: [
        'Offline RFC 5737 RDAP/DNS/TLS fixtures only; no live DNS, WHOIS or RDAP lookups performed.',
      ],
      observations: allObs,
      domain: domainAnalysis,
    }
    const sample = hosts
      .slice(0, 2)
      .map((h) => defangIndicator(h.normalized))
      .join(', ')
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Analyzed ${domainAnalysis.targets.length} host fixture(s) (${domainAnalysis.sharedInfrastructure.length} shared infra group(s), ${allObs.length} observation(s)): ${sample}.`,
      inputCount: hosts.length,
      outputCategory: def.outputCategory,
      warnings,
      specialistResult,
    }
  }

  if (agent === 'payment') {
    const paymentAnalysis = analyzePaymentSignals({
      investigationId: ctx.investigation.id,
      runId,
      analyzedAt,
      complaints: ctx.complaints,
      paymentIndicators: paymentIds,
      occurrences: ctx.occurrences,
      globalOccurrenceComplaintCounts: ctx.globalOccurrenceComplaintCounts,
    })
    const keywordMatch = paymentAnalysis.payload.keywords.length > 0
    const specialistResult: SpecialistResultRecord = {
      id: `${ctx.investigation.id}-payment-${runId}`,
      investigationId: ctx.investigation.id,
      runId,
      agent: 'payment',
      availability:
        paymentIds.length > 0 || keywordMatch ? 'available' : 'insufficient',
      analysisMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      analyzedAt,
      sourceCount: paymentIds.length,
      observationCount: paymentAnalysis.observations.length,
      limitations: paymentAnalysis.payload.limitations,
      observations: paymentAnalysis.observations,
      payment: paymentAnalysis.payload,
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Analyzed ${paymentIds.length} payment candidate(s) (${paymentAnalysis.observations.length} observation(s), keyword signal: ${keywordMatch ? 'yes' : 'no'}). Ownership not verified.`,
      inputCount: paymentIds.length,
      outputCategory: def.outputCategory,
      warnings,
      specialistResult,
    }
  }

  if (agent === 'context') {
    const ctxAnalysis = analyzeContextComplaints({
      investigationId: ctx.investigation.id,
      runId,
      analyzedAt,
      scenario: ctx.scenario,
      complaints: ctx.complaints,
      indicators: ctx.indicators,
      occurrences: ctx.occurrences,
    })
    const isInsufficient = ctx.scenario === 'insufficient-source'
    const availability = isInsufficient
      ? 'insufficient'
      : ctxAnalysis.mode === 'fallback'
        ? 'fallback'
        : 'available'
    const specialistResult: SpecialistResultRecord = {
      id: `${ctx.investigation.id}-context-${runId}`,
      investigationId: ctx.investigation.id,
      runId,
      agent: 'context',
      availability,
      analysisMode: ctxAnalysis.mode,
      fallbackReason: ctxAnalysis.fallbackReason,
      analyzedAt,
      sourceCount: ctxAnalysis.complaints.length,
      observationCount: ctxAnalysis.observations.length,
      limitations: [
        'Offline contextual simulation only; Ollama and external models were not contacted.',
        'Multilingual Tamil/Tanglish rules do not claim validated semantic accuracy.',
      ],
      observations: ctxAnalysis.observations,
      context: {
        complaints: ctxAnalysis.complaints,
        aggregatePatterns: ctxAnalysis.aggregatePatterns,
        missingInformation: ctxAnalysis.missingInformation,
      },
    }
    if (ctx.scenario === 'ai-unavailable') {
      return {
        status: 'completed',
        attempts: 1,
        executionMode: 'fallback',
        fallbackReason: 'model_unavailable',
        skipReason: null,
        errorMessage: null,
        summary: `Local AI unavailable (simulated). Deterministic fallback generated for ${ctxAnalysis.complaints.length} complaint(s) (${ctxAnalysis.observations.length} observation(s)). Ollama was not contacted.`,
        inputCount: ctx.complaints.length,
        outputCategory: def.outputCategory,
        warnings: ['Deterministic fallback used (reason: model_unavailable).'],
        specialistResult,
      }
    }
    if (ctx.scenario === 'ai-timeout') {
      return {
        status: 'completed',
        attempts: 2,
        executionMode: 'fallback',
        fallbackReason: 'timeout',
        skipReason: null,
        errorMessage: null,
        summary: `Local AI timed out after retry (simulated). Deterministic fallback generated for ${ctxAnalysis.complaints.length} complaint(s). Ollama was not contacted.`,
        inputCount: ctx.complaints.length,
        outputCategory: def.outputCategory,
        warnings: ['Deterministic fallback used (reason: timeout).'],
        specialistResult,
      }
    }
    if (isInsufficient) {
      warnings.push('Insufficient source text for contextual enrichment.')
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'mock',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Simulated contextual analysis across ${ctxAnalysis.complaints.length} complaint(s) (${ctxAnalysis.observations.length} observation(s)); no Ollama call.`,
      inputCount: ctx.complaints.length,
      outputCategory: def.outputCategory,
      warnings,
      specialistResult,
    }
  }

  if (agent === 'risk') {
    if (ctx.scenario === 'insufficient-source') {
      warnings.push('Insufficient input signals; no risk score calculated.')
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Assessed preliminary signal readiness (${ctx.indicators.length} indicator(s), ${ctx.sharedIndicatorCount} shared). No risk score was written.`,
      inputCount: ctx.indicators.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Weighted risk assessment and scoring persistence are deferred to Phase 4.13.',
    }
  }

  if (agent === 'evidence') {
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Prepared offline evidence manifest preview for ${ctx.complaints.length} source record(s). No new SHA-256 artifacts were fabricated.`,
      inputCount: ctx.complaints.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Evidence collection and integrity verification UI are deferred to Phase 4.13.',
    }
  }

  // report
  return {
    status: 'completed',
    attempts: 1,
    executionMode: 'deterministic',
    fallbackReason: null,
    skipReason: null,
    errorMessage: null,
    summary: `Synthesized report readiness summary (${ctx.complaints.length} complaint(s), ${ctx.indicators.length} indicator(s)). Preliminary; officer review required.`,
    inputCount: ctx.complaints.length,
    outputCategory: def.outputCategory,
    warnings,
    deferredNotice:
      'Officer review decisions and investigation report generation are deferred to Phase 4.14.',
  }
}
