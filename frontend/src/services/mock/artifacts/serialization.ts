function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortDeep((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/**
 * Deterministic canonical JSON serialization mirroring backend/app/services/evidence.py
 * (`json.dumps(..., sort_keys=True, ensure_ascii=False)`).
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value), null, 2)
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

export function safeDownloadFileName(
  fileName: string,
  contentType: string,
): string {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  // Never download HTML as executable .html
  if (contentType === 'text/html' && !cleaned.endsWith('.txt')) {
    return `${cleaned}.txt`
  }
  return cleaned
}
