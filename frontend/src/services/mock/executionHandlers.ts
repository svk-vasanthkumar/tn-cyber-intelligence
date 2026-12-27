import type {
  AgentExecutionMode,
  AgentName,
  AgentStatus,
  Complaint,
  Db,
  DigitalIndicator,
  ExecutionScenario,
  Investigation,
} from '../../types/domain/models'
import { defangIndicator } from './complaintValidation'
import { PAYMENT_KEYWORDS_PATTERN, WORKFLOW_AGENT_MAP } from './workflowDefinition'

export interface SimulationContext {
  investigation: Investigation
  complaints: Complaint[]
  indicators: DigitalIndicator[]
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
  for (const occ of db.occurrences) {
    if (!indIdSet.has(occ.indicatorId)) continue
    const set = globalComplaintByInd.get(occ.indicatorId) ?? new Set<string>()
    set.add(occ.complaintId)
    globalComplaintByInd.set(occ.indicatorId, set)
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
): SimulatedAgentOutcome {
  const def = WORKFLOW_AGENT_MAP[agent]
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
      deferredNotice: def.deferredPhase
        ? `Detailed specialist output deferred to Phase ${def.deferredPhase}.`
        : undefined,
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
      summary: `Queued ${Math.min(urls.length, 50)} synthetic URL fixture(s) for offline inspection (${sample}). No live website accessed.`,
      inputCount: urls.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Full website fixture inspection UI is deferred to Phase 4.12.',
    }
  }

  if (agent === 'domain') {
    if (hosts.length > 50) warnings.push('Host count exceeds backend limit of 50 (domain_limit).')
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
      summary: `Prepared ${Math.min(hosts.length, 50)} host fixture(s) (${sample}). No DNS/WHOIS lookup performed.`,
      inputCount: hosts.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Full domain and infrastructure enrichment UI is deferred to Phase 4.12.',
    }
  }

  if (agent === 'payment') {
    const keywordMatch = PAYMENT_KEYWORDS_PATTERN.test(ctx.combinedText)
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'deterministic',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Scanned ${paymentIds.length} payment candidate(s) (keyword signal: ${keywordMatch ? 'yes' : 'no'}). No bank or account verification performed.`,
      inputCount: paymentIds.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Full payment identifier analysis UI is deferred to Phase 4.12.',
    }
  }

  if (agent === 'context') {
    if (ctx.scenario === 'ai-unavailable') {
      return {
        status: 'completed',
        attempts: 1,
        executionMode: 'fallback',
        fallbackReason: 'model_unavailable',
        skipReason: null,
        errorMessage: null,
        summary:
          'Local AI model simulated as unavailable. Deterministic fallback summary used; Ollama was not contacted.',
        inputCount: ctx.complaints.length,
        outputCategory: def.outputCategory,
        warnings: ['Deterministic fallback used (reason: model_unavailable).'],
        deferredNotice:
          'Detailed contextual analysis results are deferred to Phase 4.12.',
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
        summary:
          'Local AI inference simulated as timed out after retry. Deterministic fallback summary used; Ollama was not contacted.',
        inputCount: ctx.complaints.length,
        outputCategory: def.outputCategory,
        warnings: ['Deterministic fallback used (reason: timeout).'],
        deferredNotice:
          'Detailed contextual analysis results are deferred to Phase 4.12.',
      }
    }
    if (ctx.scenario === 'insufficient-source') {
      warnings.push('Insufficient source text for contextual enrichment.')
    }
    return {
      status: 'completed',
      attempts: 1,
      executionMode: 'mock',
      fallbackReason: null,
      skipReason: null,
      errorMessage: null,
      summary: `Simulated neutral contextual summary across ${ctx.complaints.length} complaint(s) (offline mock; no Ollama call).`,
      inputCount: ctx.complaints.length,
      outputCategory: def.outputCategory,
      warnings,
      deferredNotice:
        'Detailed contextual analysis results are deferred to Phase 4.12.',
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
