import type { EvidenceRecord } from '../../../types/domain/models'

const validKinds = new Set([
  'synthetic_text',
  'synthetic_html',
  'synthetic_json',
])
const validTypes = new Set([
  'text/plain',
  'text/html',
  'application/json',
])

export function validateEvidenceExtensions(
  row: EvidenceRecord,
  fail: () => never,
): void {
  if (!validKinds.has(row.kind) || !validTypes.has(row.contentType)) fail()
  if (row.lastComputedSha256 !== undefined && row.lastComputedSha256 !== null) {
    if (!/^[a-f0-9]{64}$/.test(row.lastComputedSha256)) fail()
  }
  if (row.lastVerifiedAt !== undefined && row.lastVerifiedAt !== null) {
    if (
      typeof row.lastVerifiedAt !== 'string' ||
      !Number.isFinite(Date.parse(row.lastVerifiedAt))
    ) {
      fail()
    }
  }
  if (row.fileName !== undefined && typeof row.fileName !== 'string') fail()
}
