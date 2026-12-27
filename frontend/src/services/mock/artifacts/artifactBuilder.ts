import type {
  AgentExecution,
  EvidenceArtifactType,
  EvidenceContent,
  EvidenceRecord,
  Investigation,
  RiskAssessment,
  SpecialistResultRecord,
} from '../../../types/domain/models'
import { computeSha256 } from './integrity'
import { canonicalJson, utf8ByteLength } from './serialization'

export const EVIDENCE_LIMITS = {
  maxArtifactBytes: 256 * 1024,
  maxPreviewChars: 8000,
  maxBatchVerify: 20,
} as const

export interface PreparedArtifact {
  record: EvidenceRecord
  content: EvidenceContent
}

/**
 * Builds deterministic synthetic evidence artifacts mirroring backend/app/services/evidence.py:collect()
 * (`website`, `domain`, `payment`, `risk`, `results`) strictly from available persisted records.
 */
export async function buildEvidenceArtifacts(params: {
  investigation: Investigation
  runId: string
  collectedAt: string
  specialistResults: SpecialistResultRecord[]
  risk: RiskAssessment | null
  executions: AgentExecution[]
}): Promise<PreparedArtifact[]> {
  const invId = params.investigation.id
  const drafts: Array<{
    artifactType: EvidenceArtifactType
    fileName: string
    kind: EvidenceRecord['kind']
    contentType: EvidenceRecord['contentType']
    sourceAgent: EvidenceRecord['sourceAgent']
    sourceRecordId: string
    complaintIds: string[]
    indicatorIds: string[]
    text: string
  }> = []

  const specByAgent = new Map(params.specialistResults.map((r) => [r.agent, r]))

  for (const agent of ['website', 'domain', 'payment', 'context'] as const) {
    const rec = specByAgent.get(agent)
    if (!rec) continue
    const complaintIds = Array.from(
      new Set(rec.observations.flatMap((o) => o.relatedComplaintIds)),
    )
    const indicatorIds = Array.from(
      new Set(rec.observations.flatMap((o) => o.relatedIndicatorIds)),
    )
    drafts.push({
      artifactType: agent,
      fileName: `${invId}_${agent}.json`,
      kind: 'synthetic_json',
      contentType: 'application/json',
      sourceAgent: agent,
      sourceRecordId: rec.id,
      complaintIds,
      indicatorIds,
      text: canonicalJson({
        synthetic: true,
        notice: 'Preliminary synthetic analysis output — not certified evidence.',
        investigationId: invId,
        runId: params.runId,
        agent,
        availability: rec.availability,
        analysisMode: rec.analysisMode,
        analyzedAt: rec.analyzedAt,
        observationCount: rec.observationCount,
        observations: rec.observations,
        data:
          agent === 'website'
            ? rec.website
            : agent === 'domain'
              ? rec.domain
              : agent === 'payment'
                ? rec.payment
                : rec.context,
      }),
    })
  }

  if (params.risk) {
    drafts.push({
      artifactType: 'risk',
      fileName: `${invId}_risk.json`,
      kind: 'synthetic_json',
      contentType: 'application/json',
      sourceAgent: 'risk',
      sourceRecordId: params.risk.id,
      complaintIds: [],
      indicatorIds: [],
      text: canonicalJson({
        synthetic: true,
        notice: 'Provisional review priority only — not certified evidence.',
        ...params.risk,
      }),
    })
  }

  // Always include a bounded execution summary manifest ("results")
  drafts.push({
    artifactType: 'results',
    fileName: `${invId}_results_summary.json`,
    kind: 'synthetic_json',
    contentType: 'application/json',
    sourceAgent: 'evidence',
    sourceRecordId: params.runId,
    complaintIds: params.investigation.scopeSnapshot?.complaintIds ?? [],
    indicatorIds: params.investigation.scopeSnapshot?.indicatorIds ?? [],
    text: canonicalJson({
      synthetic: true,
      notice: 'Execution run summary manifest — not an official report.',
      investigationId: invId,
      runId: params.runId,
      scope: params.investigation.scope,
      agents: params.executions.map((e) => ({
        agent: e.agent,
        status: e.status,
        executionMode: e.executionMode,
        attempts: e.attempts,
        elapsedMs: e.elapsedMs,
      })),
    }),
  })

  const prepared: PreparedArtifact[] = []
  for (const draft of drafts) {
    const bytes = utf8ByteLength(draft.text)
    if (bytes === 0 || bytes > EVIDENCE_LIMITS.maxArtifactBytes) continue
    const digest = await computeSha256(draft.text)
    const id = `${invId}-EV-${params.runId}-${draft.artifactType}`
    prepared.push({
      content: { id, text: draft.text },
      record: {
        id,
        investigationId: invId,
        sourceReference: `investigation/${invId}/${draft.artifactType}`,
        contentReference: id,
        kind: draft.kind,
        contentType: draft.contentType,
        bytes,
        sha256: digest,
        collectedAt: params.collectedAt,
        integrity: 'unchecked',
        runId: params.runId,
        fileName: draft.fileName,
        artifactType: draft.artifactType,
        sourceAgent: draft.sourceAgent,
        sourceRecordId: draft.sourceRecordId,
        relatedComplaintIds: draft.complaintIds,
        relatedIndicatorIds: draft.indicatorIds,
        lastVerifiedAt: null,
        lastComputedSha256: null,
        synthetic: true,
      },
    })
  }
  return prepared
}
