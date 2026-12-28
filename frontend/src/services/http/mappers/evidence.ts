import type {
  BackendEvidenceMetadataDto,
  BackendEvidenceVerifyDto,
} from '../dto/evidence'

export interface ApiEvidenceMetadata {
  readonly id: string
  readonly caseId: string
  readonly kind: string
  readonly source: string
  readonly size: number
  readonly digest: string
  readonly createdAt: string
  readonly suggestedFileName: string
}

export interface ApiEvidenceVerifyResult {
  readonly evidenceId: string
  readonly intact: boolean
  readonly checkedAt: string
}

export function sanitizeEvidenceFileName(id: string): string {
  const safe = id.replace(/[^0-9a-f]/gi, '').toLowerCase()
  return `${safe || 'evidence'}.bin`
}

export function mapBackendEvidenceMetadataDto(
  dto: BackendEvidenceMetadataDto,
): ApiEvidenceMetadata {
  return {
    id: dto.id,
    caseId: dto.case_id,
    kind: dto.kind,
    source: dto.source,
    size: dto.size,
    digest: dto.digest,
    createdAt: dto.created_at,
    suggestedFileName: sanitizeEvidenceFileName(dto.id),
  }
}

export function mapBackendEvidenceVerifyDto(
  evidenceId: string,
  dto: BackendEvidenceVerifyDto,
): ApiEvidenceVerifyResult {
  return {
    evidenceId,
    intact: dto.intact,
    checkedAt: new Date().toISOString(),
  }
}

export async function computeBrowserSha256Hex(blob: Blob): Promise<string> {
  const bytes = await blob.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}
