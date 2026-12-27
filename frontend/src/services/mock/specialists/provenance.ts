import type {
  ObservationSeverity,
  SourceProvenance,
  SpecialistAgent,
  SpecialistObservation,
} from '../../../types/domain/models'

export function createProvenance(params: {
  sourceType: SourceProvenance['sourceType']
  sourceId: string
  fixtureId: string | null
  investigationId: string
  agent: SpecialistAgent
  runId: string
  analysisMethod: SourceProvenance['analysisMethod']
  analyzedAt: string
  complaintIds: string[]
  indicatorIds: string[]
}): SourceProvenance {
  return {
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    fixtureId: params.fixtureId,
    investigationId: params.investigationId,
    agent: params.agent,
    runId: params.runId,
    analysisMethod: params.analysisMethod,
    analyzedAt: params.analyzedAt,
    complaintIds: Array.from(new Set(params.complaintIds)),
    indicatorIds: Array.from(new Set(params.indicatorIds)),
    synthetic: true,
  }
}

export function createObservation(params: {
  id: string
  investigationId: string
  runId: string
  agent: SpecialistAgent
  code: string
  category: string
  severity: ObservationSeverity
  titleKey: string
  description: string
  excerpt: string | null
  relatedComplaintIds: string[]
  relatedIndicatorIds: string[]
  sourceReference: string
  limitations: string[]
  provenance: SourceProvenance
}): SpecialistObservation {
  return {
    id: params.id,
    investigationId: params.investigationId,
    runId: params.runId,
    agent: params.agent,
    code: params.code,
    category: params.category,
    severity: params.severity,
    titleKey: params.titleKey,
    description: params.description,
    excerpt: params.excerpt ? params.excerpt.slice(0, 320) : null,
    relatedComplaintIds: Array.from(new Set(params.relatedComplaintIds)),
    relatedIndicatorIds: Array.from(new Set(params.relatedIndicatorIds)),
    sourceReference: params.sourceReference,
    verificationStatus: 'preliminary_unverified',
    limitations: params.limitations,
    provenance: params.provenance,
  }
}
