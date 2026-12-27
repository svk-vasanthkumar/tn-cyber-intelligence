import type { EvidenceRecord } from '../../../types/domain/models'
import { sha256 } from '../digest'
import { utf8ByteLength } from './serialization'

export async function computeSha256(text: string): Promise<string> {
  return sha256(text)
}

export async function verifyEvidenceBytes(
  record: EvidenceRecord,
  text: string | null,
): Promise<{
  intact: boolean
  computedSha256: string
  byteSize: number
  payloadMissing: boolean
  verifiedAt: string
}> {
  const verifiedAt = new Date().toISOString()
  if (text === null) {
    return {
      intact: false,
      computedSha256: '',
      byteSize: 0,
      payloadMissing: true,
      verifiedAt,
    }
  }
  const byteSize = utf8ByteLength(text)
  const computedSha256 = await computeSha256(text)
  const intact =
    byteSize === record.bytes && computedSha256 === record.sha256
  return {
    intact,
    computedSha256,
    byteSize,
    payloadMissing: false,
    verifiedAt,
  }
}
