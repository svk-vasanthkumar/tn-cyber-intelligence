import type { Db, SpecialistResultRecord } from '../../../types/domain/models'

const validAgents = new Set(['website', 'domain', 'payment', 'context'])
const validAvail = new Set([
  'not_executed',
  'waiting',
  'running',
  'available',
  'fallback',
  'skipped',
  'failed',
  'insufficient',
  'historical_unavailable',
])
const validModes = new Set(['deterministic', 'mock', 'fallback'])

function isIsoDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  )
}

export function validateSpecialistResults(
  rows: unknown,
  db: Db,
  fail: () => never,
): void {
  if (!Array.isArray(rows)) fail()
  const caseIds = new Set(db.investigations.map((row) => row.id))
  const seenIds = new Set<string>()
  const seenKeys = new Set<string>()

  for (const raw of rows as SpecialistResultRecord[]) {
    if (!raw || typeof raw !== 'object') fail()
    if (
      typeof raw.id !== 'string' ||
      !raw.id.trim() ||
      seenIds.has(raw.id) ||
      typeof raw.investigationId !== 'string' ||
      !caseIds.has(raw.investigationId) ||
      typeof raw.runId !== 'string' ||
      !raw.runId.trim() ||
      !validAgents.has(raw.agent) ||
      !validAvail.has(raw.availability) ||
      !validModes.has(raw.analysisMode) ||
      !isIsoDate(raw.analyzedAt) ||
      !Number.isInteger(raw.sourceCount) ||
      raw.sourceCount < 0 ||
      !Number.isInteger(raw.observationCount) ||
      raw.observationCount < 0 ||
      !Array.isArray(raw.limitations) ||
      !Array.isArray(raw.observations)
    ) {
      fail()
    }
    const composite = `${raw.investigationId}:${raw.agent}:${raw.runId}`
    if (seenKeys.has(composite)) fail()
    seenIds.add(raw.id)
    seenKeys.add(composite)

    for (const obs of raw.observations) {
      if (
        !obs ||
        typeof obs.id !== 'string' ||
        !obs.id.trim() ||
        obs.investigationId !== raw.investigationId ||
        obs.agent !== raw.agent ||
        typeof obs.code !== 'string' ||
        obs.verificationStatus !== 'preliminary_unverified' ||
        !obs.provenance ||
        obs.provenance.synthetic !== true ||
        !isIsoDate(obs.provenance.analyzedAt)
      ) {
        fail()
      }
    }
  }
}
