import type { RiskAssessment } from '../../../types/domain/models'

const validDims = new Set([
  'website',
  'domain',
  'payment',
  'correlation',
  'context',
])

export function validateRiskExtensions(
  row: RiskAssessment,
  fail: () => never,
): void {
  if (row.rawScore !== undefined) {
    if (!Number.isFinite(row.rawScore) || row.rawScore < 0) fail()
  }
  if (row.modelVersion !== undefined && typeof row.modelVersion !== 'string') {
    fail()
  }
  if (row.capped !== undefined && typeof row.capped !== 'boolean') {
    fail()
  }
  if (row.coverage !== undefined) {
    if (
      !Array.isArray(row.coverage) ||
      row.coverage.some((d) => !validDims.has(d))
    ) {
      fail()
    }
  }
  if (row.contributions !== undefined) {
    if (!Array.isArray(row.contributions)) fail()
    for (const c of row.contributions) {
      if (
        !c ||
        !validDims.has(c.dimension) ||
        typeof c.flagCode !== 'string' ||
        !Number.isFinite(c.weight) ||
        c.weight < 0 ||
        !Number.isFinite(c.points) ||
        c.points < 0
      ) {
        fail()
      }
    }
  }
}
