import type {
  AgentExecution,
  AgentName,
  Db,
  ExecutionScenario,
  InvestigationStatus,
  NotificationLabel,
  Officer,
} from '../../types/domain/models'
import { ServiceError, type Actor } from '../contracts/service'
import { read, transact } from './database'
import { sha256 } from './digest'
import {
  buildSimulationContext,
  runSimulatedAgent,
  shouldSkipAgent,
} from './executionHandlers'
import { resolveWebsiteFixture } from './specialists/fixtures'
import { computeRiskAssessment } from './risk/scoring'
import {
  buildEvidenceArtifacts,
  type PreparedArtifact,
} from './artifacts/artifactBuilder'
import { buildReportSnapshot } from './reports/reportBuilder'
import { INVESTIGATION_LIMITS } from './investigationValidation'
import { allows } from './permissions'
import {
  isFastExecutionMode,
  resolveExecutionScenario,
  stepDelayMs,
  TERMINAL_FAILURE_AGENTS,
  WORKFLOW_AGENTS,
  WORKFLOW_VERSION,
} from './workflowDefinition'

const now = () => new Date().toISOString()
const makeId = () => crypto.randomUUID()

interface ActiveRun {
  runId: string
  timer: ReturnType<typeof setTimeout>
}

const activeRuns = new Map<string, ActiveRun>()
let recoveryStarted = false

function appendAudit(
  db: Db,
  officer: Officer | undefined,
  action: string,
  resourceId: string,
  outcome: 'success' | 'failed' | 'denied',
  description: string,
) {
  db.audit.push({
    id: 'AUD-' + makeId().slice(0, 8).toUpperCase(),
    actorId: officer?.id ?? null,
    actorRole: officer?.role ?? null,
    action,
    resourceType: 'investigation',
    resourceId,
    outcome,
    description,
    createdAt: now(),
  })
}

function appendTerminalNotification(
  db: Db,
  investigationId: string,
  runId: string,
  recipientId: string,
  outcome: InvestigationStatus,
) {
  const notifId = `NOTICE-EXEC-${runId}`
  if (db.notifications.some((n) => n.id === notifId)) return
  const label: NotificationLabel =
    outcome === 'completed'
      ? 'executionCompleted'
      : outcome === 'partial'
        ? 'executionPartial'
        : outcome === 'failed'
          ? 'executionFailed'
          : 'executionCancelled'
  db.notifications.push({
    id: notifId,
    label,
    resource: { kind: 'investigation', id: investigationId },
    read: false,
    recipientId,
    createdAt: now(),
  })
}

function clearActiveTimer(investigationId: string) {
  const current = activeRuns.get(investigationId)
  if (current) {
    clearTimeout(current.timer)
    activeRuns.delete(investigationId)
  }
}

function scheduleNextStep(
  investigationId: string,
  runId: string,
  expectedAgent: AgentName,
  delayMs: number,
) {
  clearActiveTimer(investigationId)
  const timer = setTimeout(() => {
    activeRuns.delete(investigationId)
    void advanceExecutionStep(investigationId, runId, expectedAgent)
  }, Math.max(10, delayMs))
  activeRuns.set(investigationId, { runId, timer })
}

async function advanceExecutionStep(
  investigationId: string,
  runId: string,
  expectedAgent: AgentName,
): Promise<void> {
  try {
    // Precompute Web Crypto SHA-256 digests for website HTML fixtures outside the sync transaction.
    let htmlHashes: Map<string, string> | undefined
    if (expectedAgent === 'website') {
      const urls = await read((db) => {
        const inv = db.investigations.find((item) => item.id === investigationId)
        if (!inv || inv.status !== 'running') return []
        const ctx = buildSimulationContext(
          db,
          inv,
          inv.executionRun?.scenario ?? 'normal',
        )
        return ctx.indicators
          .filter((i) => i.type === 'url')
          .slice(0, 50)
          .map((i) => i.normalized)
      })
      const uniqueFixtures = new Map<string, string>()
      for (const u of urls) {
        const fix = resolveWebsiteFixture(u)
        if (fix && !uniqueFixtures.has(fix.fixtureId)) {
          uniqueFixtures.set(fix.fixtureId, fix.html)
        }
      }
      if (uniqueFixtures.size > 0) {
        htmlHashes = new Map()
        for (const [fixtureId, html] of uniqueFixtures.entries()) {
          htmlHashes.set(fixtureId, await sha256(html))
        }
      }
    }

    // Precompute Web Crypto SHA-256 evidence artifacts outside the sync transaction.
    let preparedArtifacts: PreparedArtifact[] | undefined
    const collectedAtForEvidence = now()
    if (expectedAgent === 'evidence') {
      const snapshot = await read((db) => {
        const inv = db.investigations.find((item) => item.id === investigationId)
        if (!inv || inv.status !== 'running' || inv.executionRun?.runId !== runId) {
          return null
        }
        return {
          investigation: inv,
          specialistResults: (db.specialistResults ?? []).filter(
            (r) => r.investigationId === investigationId && r.runId === runId,
          ),
          risk:
            db.risk.find(
              (r) => r.investigationId === investigationId && r.runId === runId,
            ) ?? null,
          executions: db.executions.filter(
            (e) => e.investigationId === investigationId,
          ),
        }
      })
      if (snapshot) {
        preparedArtifacts = await buildEvidenceArtifacts({
          investigation: snapshot.investigation,
          runId,
          collectedAt: collectedAtForEvidence,
          specialistResults: snapshot.specialistResults,
          risk: snapshot.risk,
          executions: snapshot.executions,
        })
      }
    }

    const nextSchedule = await transact<{ agent: AgentName; delayMs: number } | null>(
      (db) => {
        const inv = db.investigations.find((item) => item.id === investigationId)
        if (
          !inv ||
          inv.status !== 'running' ||
          !inv.executionRun ||
          inv.executionRun.runId !== runId ||
          inv.executionRun.currentAgent !== expectedAgent
        ) {
          return null
        }

        const run = inv.executionRun
        const invExecs = db.executions.filter(
          (row) => row.investigationId === investigationId,
        )
        const currentExec = invExecs.find(
          (row) => row.status === 'running' && row.agent === expectedAgent,
        )
        if (!currentExec) return null

        const ctx = buildSimulationContext(db, inv, run.scenario)
        const finishedAt = now()
        const outcome = runSimulatedAgent(currentExec.agent, ctx, {
          runId,
          analyzedAt: finishedAt,
          htmlHashes,
        })
        const elapsedMs = Math.max(
          0,
          Date.parse(finishedAt) - Date.parse(currentExec.startedAt),
        )

        if (outcome.specialistResult) {
          db.specialistResults ??= []
          const exists = db.specialistResults.some(
            (row) =>
              row.investigationId === investigationId &&
              row.agent === outcome.specialistResult!.agent &&
              row.runId === runId,
          )
          if (!exists) {
            db.specialistResults.push(outcome.specialistResult)
          }
        }

        // Phase 4.13: Persist deterministic backend-aligned risk assessment atomically.
        if (currentExec.agent === 'risk' && outcome.status === 'completed') {
          const riskId = `${investigationId}-RISK-${runId}`
          if (!db.risk.some((r) => r.id === riskId)) {
            const findingId = `${investigationId}-F-${runId}`
            if (!db.findings.some((f) => f.id === findingId)) {
              db.findings.push({
                id: findingId,
                executionId: currentExec.id,
                summary:
                  'Automated backend-aligned preliminary priority assessment (synthetic inputs).',
                evidenceIds: [],
                source: 'synthetic',
              })
            }
            const specResults = (db.specialistResults ?? []).filter(
              (r) => r.investigationId === investigationId && r.runId === runId,
            )
            const hasCorr =
              ctx.sharedIndicatorCount > 0 || ctx.linkedClusterIds.length > 0
            const computed = computeRiskAssessment({
              investigationId,
              runId,
              createdAt: finishedAt,
              findingId,
              specialistResults: specResults,
              hasCorrelationLinks: hasCorr,
              complaints: ctx.complaints,
            })
            db.risk.push(computed.assessment)
            currentExec.summary = `Calculated provisional risk score ${computed.assessment.score}/100 (${computed.assessment.level}) from ${computed.assessment.contributions?.length ?? 0} supported flag(s) across ${computed.assessment.coverage?.length ?? 0}/5 dimension(s).`
            delete currentExec.deferredNotice
          }
        }

        // Phase 4.13: Persist SHA-256 hashed synthetic evidence artifacts atomically.
        if (
          currentExec.agent === 'evidence' &&
          outcome.status === 'completed' &&
          preparedArtifacts
        ) {
          let storedCount = 0
          let totalBytes = 0
          for (const item of preparedArtifacts) {
            if (!db.evidence.some((e) => e.id === item.record.id)) {
              db.contents.push(item.content)
              db.evidence.push(item.record)
              storedCount++
              totalBytes += item.record.bytes
            }
          }
          currentExec.summary = `Persisted ${storedCount} synthetic evidence artifact(s) (${totalBytes} UTF-8 bytes) with Web Crypto SHA-256 digests.`
          delete currentExec.deferredNotice
        }

        // Phase 4.14: Persist preliminary unreviewed report snapshot atomically on report stage.
        if (currentExec.agent === 'report' && outcome.status === 'completed') {
          const repId = `${investigationId}-REP-${runId}`
          if (!db.reports.some((r) => r.id === repId)) {
            const existingVersions = db.reports.filter(
              (r) => r.investigationId === investigationId,
            )
            const version = existingVersions.length + 1
            const prev = existingVersions.sort(
              (a, b) => (b.version ?? 1) - (a.version ?? 1),
            )[0]
            const { summary, snapshot } = buildReportSnapshot({
              db,
              investigation: inv,
              reportId: repId,
              version,
              reportType: 'preliminary',
              generatedAt: finishedAt,
              language: 'en',
              review: null,
            })
            db.reports.push({
              id: repId,
              investigationId,
              reviewId: null,
              classification: 'preliminary',
              summary,
              createdAt: finishedAt,
              version,
              reportType: 'preliminary',
              runId,
              generatedBy: run.initiatedBy,
              language: 'en',
              previousReportId: prev?.id ?? null,
              snapshot,
              synthetic: true,
            })
            currentExec.summary = `Generated preliminary unreviewed report ${repId} (v${version}). Officer verification required.`
            delete currentExec.deferredNotice
          }
        }

        currentExec.status = outcome.status
        currentExec.attempts = outcome.attempts
        currentExec.elapsedMs = elapsedMs
        currentExec.completedAt = finishedAt
        currentExec.executionMode = outcome.executionMode
        currentExec.fallbackReason = outcome.fallbackReason
        currentExec.skipReason = outcome.skipReason
        currentExec.errorMessage = outcome.errorMessage
        currentExec.summary = outcome.summary
        currentExec.inputCount = outcome.inputCount
        currentExec.outputCategory = outcome.outputCategory
        currentExec.warnings = outcome.warnings
        if (outcome.deferredNotice) {
          currentExec.deferredNotice = outcome.deferredNotice
        }

        run.lastTransitionAt = finishedAt
        inv.updatedAt = finishedAt

        const initiator = db.officers.find((o) => o.id === run.initiatedBy)

        // Terminal failure mirrors backend workflow.py: complaint/indicators -> END
        if (
          (outcome.status === 'failed' || outcome.status === 'timeout') &&
          TERMINAL_FAILURE_AGENTS.has(currentExec.agent)
        ) {
          for (const row of invExecs) {
            if (row.status === 'waiting') {
              row.status = 'skipped'
              row.skipReason = 'prerequisite_failed'
              row.attempts = 0
              row.elapsedMs = 0
              row.completedAt = finishedAt
              row.summary = `Skipped because required prerequisite ${currentExec.agent} failed.`
            }
          }
          inv.status = 'failed'
          run.currentAgent = null
          run.completedAt = finishedAt
          run.terminalOutcome = 'failed'
          appendAudit(
            db,
            initiator,
            'execution-failed',
            investigationId,
            'failed',
            `Simulated run ${runId} failed at required agent ${currentExec.agent}.`,
          )
          appendTerminalNotification(
            db,
            investigationId,
            runId,
            run.initiatedBy,
            'failed',
          )
          return null
        }

        // Advance sequentially; skip conditional agents cleanly in the same transition
        const orderedWaiting = WORKFLOW_AGENTS.map((def) =>
          invExecs.find(
            (row) => row.agent === def.id && row.status === 'waiting',
          ),
        ).filter((item): item is AgentExecution => item !== undefined)

        for (const candidate of orderedWaiting) {
          const skipReason = shouldSkipAgent(candidate.agent, ctx)
          if (skipReason) {
            candidate.status = 'skipped'
            candidate.skipReason = skipReason
            candidate.attempts = 0
            candidate.elapsedMs = 0
            candidate.completedAt = finishedAt
            candidate.executionMode = 'deterministic'
            candidate.summary = `Skipped (${skipReason.replaceAll('_', ' ')}) based on read-only scope snapshot.`
            continue
          }
          candidate.status = 'running'
          candidate.attempts = 1
          candidate.startedAt = finishedAt
          run.currentAgent = candidate.agent
          return {
            agent: candidate.agent,
            delayMs: stepDelayMs(candidate.agent, run.fastMode),
          }
        }

        // No more waiting agents -> finalize investigation outcome
        const anyRecoverableFailure = invExecs.some(
          (row) => row.status === 'failed' || row.status === 'timeout',
        )
        const finalStatus: InvestigationStatus = anyRecoverableFailure
          ? 'partial'
          : 'completed'
        const fallbackUsed = invExecs.some(
          (row) => row.executionMode === 'fallback',
        )
        inv.status = finalStatus
        run.currentAgent = null
        run.completedAt = finishedAt
        run.terminalOutcome = finalStatus
        appendAudit(
          db,
          initiator,
          finalStatus === 'partial' ? 'execution-partial' : 'execution-complete',
          investigationId,
          'success',
          `Simulated run ${runId} finished with status ${finalStatus}${fallbackUsed ? ' (deterministic fallback used)' : ''}.`,
        )
        appendTerminalNotification(
          db,
          investigationId,
          runId,
          run.initiatedBy,
          finalStatus,
        )
        return null
      },
    )

    if (nextSchedule) {
      scheduleNextStep(
        investigationId,
        runId,
        nextSchedule.agent,
        nextSchedule.delayMs,
      )
    }
  } catch {
    // Storage error or recovery state stops scheduling safely without infinite loops.
    clearActiveTimer(investigationId)
  }
}

export async function startExecution(
  investigationId: string,
  actor: Actor,
  resolveOfficer: (db: Db, actor: Actor) => Officer,
  scenarioOverride?: ExecutionScenario,
): Promise<{ runId: string; investigationId: string; scenario: ExecutionScenario }> {
  const result = await transact((db, config) => {
    const officer = resolveOfficer(db, actor)
    if (!allows(officer.role, 'investigate')) {
      throw new ServiceError('forbidden')
    }
    const inv = db.investigations.find((item) => item.id === investigationId)
    if (!inv) {
      throw new ServiceError('not_found', undefined, investigationId)
    }
    if (
      inv.investigatorId !== officer.id &&
      !allows(officer.role, 'administer')
    ) {
      throw new ServiceError('forbidden')
    }
    if (inv.status !== 'queued') {
      throw new ServiceError('conflict', { status: inv.status }, investigationId)
    }
    const hasExistingExecs = db.executions.some(
      (row) => row.investigationId === investigationId,
    )
    if (hasExistingExecs || inv.executionRun) {
      throw new ServiceError('conflict', { execution: 'already_exists' }, investigationId)
    }

    // Only administrators may pass an explicit scenario override; others use global config.
    const scenario: ExecutionScenario =
      scenarioOverride && allows(officer.role, 'administer')
        ? scenarioOverride
        : resolveExecutionScenario(config.scenario)
    const fastMode = isFastExecutionMode()
    const runId = 'RUN-' + makeId().slice(0, 8).toUpperCase()
    const startedAt = now()

    inv.status = 'running'
    inv.updatedAt = startedAt
    inv.executionRun = {
      runId,
      workflowVersion: WORKFLOW_VERSION,
      initiatedBy: officer.id,
      scenario,
      startedAt,
      lastTransitionAt: startedAt,
      completedAt: null,
      currentAgent: WORKFLOW_AGENTS[0].id,
      fastMode,
    }

    for (const def of WORKFLOW_AGENTS) {
      const isFirst = def.order === 1
      db.executions.push({
        id: `${investigationId}-${def.id}`,
        investigationId,
        agent: def.id,
        status: isFirst ? 'running' : 'waiting',
        attempts: isFirst ? 1 : 0,
        startedAt,
        elapsedMs: null,
        completedAt: null,
        executionMode: 'deterministic',
        outputCategory: def.outputCategory,
        runId,
        ...(def.deferredPhase
          ? {
              deferredNotice: `Detailed output deferred to Phase ${def.deferredPhase}.`,
            }
          : {}),
      })
    }

    appendAudit(
      db,
      officer,
      'execution-start',
      investigationId,
      'success',
      `Started simulated 10-agent run ${runId} (scenario: ${scenario}, workflow: ${WORKFLOW_VERSION}).`,
    )

    return {
      runId,
      investigationId,
      scenario,
      delayMs: stepDelayMs(WORKFLOW_AGENTS[0].id, fastMode),
    }
  })

  scheduleNextStep(
    result.investigationId,
    result.runId,
    WORKFLOW_AGENTS[0].id,
    result.delayMs,
  )
  return {
    runId: result.runId,
    investigationId: result.investigationId,
    scenario: result.scenario,
  }
}

export async function cancelExecution(
  investigationId: string,
  actor: Actor,
  resolveOfficer: (db: Db, actor: Actor) => Officer,
  reason?: string,
) {
  clearActiveTimer(investigationId)
  return transact((db) => {
    const officer = resolveOfficer(db, actor)
    if (!allows(officer.role, 'investigate')) {
      throw new ServiceError('forbidden')
    }
    const inv = db.investigations.find((item) => item.id === investigationId)
    if (!inv) {
      throw new ServiceError('not_found', undefined, investigationId)
    }
    if (
      inv.investigatorId !== officer.id &&
      !allows(officer.role, 'administer')
    ) {
      throw new ServiceError('forbidden')
    }
    if (inv.status !== 'queued' && inv.status !== 'running') {
      throw new ServiceError('conflict', undefined, investigationId)
    }
    const trimmedReason = reason?.trim()
    if (
      trimmedReason &&
      trimmedReason.length > INVESTIGATION_LIMITS.cancellationReasonMax
    ) {
      throw new ServiceError('validation', { reason: 'maxLength' })
    }

    const wasRunning = inv.status === 'running'
    const cancelledAt = now()
    inv.status = 'cancelled'
    inv.updatedAt = cancelledAt
    if (trimmedReason) inv.cancellationReason = trimmedReason

    if (inv.executionRun) {
      inv.executionRun.cancelledBy = officer.id
      inv.executionRun.completedAt = cancelledAt
      inv.executionRun.lastTransitionAt = cancelledAt
      inv.executionRun.currentAgent = null
      inv.executionRun.terminalOutcome = 'cancelled'
    }

    for (const execution of db.executions) {
      if (execution.investigationId !== investigationId) continue
      if (execution.status === 'running' || execution.status === 'waiting') {
        execution.status = 'cancelled'
        execution.completedAt = cancelledAt
        execution.elapsedMs =
          execution.elapsedMs ??
          Math.max(0, Date.parse(cancelledAt) - Date.parse(execution.startedAt))
        execution.summary = 'Cancelled by officer before completion.'
      }
    }

    appendAudit(
      db,
      officer,
      'cancel',
      investigationId,
      'success',
      trimmedReason
        ? `Cancelled investigation (${trimmedReason}).`
        : 'Cancelled investigation.',
    )
    if (wasRunning && inv.executionRun) {
      appendTerminalNotification(
        db,
        investigationId,
        inv.executionRun.runId,
        inv.executionRun.initiatedBy,
        'cancelled',
      )
    }
    return inv
  })
}

export async function recoverActiveExecutions(): Promise<string[]> {
  try {
    const active = await read((db) =>
      db.investigations
        .filter((inv) => inv.status === 'running' && Boolean(inv.executionRun))
        .map((inv) => ({
          id: inv.id,
          runId: inv.executionRun!.runId,
          agent: inv.executionRun!.currentAgent ?? 'complaint',
          fastMode: inv.executionRun!.fastMode,
        })),
    )
    const recovered: string[] = []
    for (const item of active) {
      if (!activeRuns.has(item.id)) {
        const delay = item.fastMode
          ? stepDelayMs(item.agent, true)
          : Math.min(800, stepDelayMs(item.agent, false))
        scheduleNextStep(item.id, item.runId, item.agent, delay)
        recovered.push(item.id)
      }
    }
    recoveryStarted = true
    return recovered
  } catch {
    return []
  }
}

export function hasRecoveredOnce(): boolean {
  return recoveryStarted
}

/**
 * Cancel every pending simulation timer in this tab.
 * Invoked before prototype database reset to prevent late writes after reset.
 */
export function cancelAllActiveTimers(): number {
  const count = activeRuns.size
  for (const entry of activeRuns.values()) {
    clearTimeout(entry.timer)
  }
  activeRuns.clear()
  return count
}
