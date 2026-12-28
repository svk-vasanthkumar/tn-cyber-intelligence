import type {
  BackendExtractionResponseDto,
  BackendIndicatorDto,
  BackendIndicatorListDto,
} from '../dto/indicators'

export interface ApiIndicatorOccurrence {
  readonly id: number
  readonly complaintId: number
  readonly indicatorType: string
  readonly value: string
  readonly normalizedValue: string | null
  readonly extractionMethod: string
  readonly createdAt: string
}

export interface ApiIndicatorPage {
  readonly total: number
  readonly skip: number
  readonly limit: number
  readonly items: ApiIndicatorOccurrence[]
}

export interface ApiExtractionResult {
  readonly complaintId: number
  readonly complaintRef: string
  readonly totalDetected: number
  readonly newlySaved: number
  readonly duplicates: number
  readonly indicators: ApiIndicatorOccurrence[]
}

export interface ApiCanonicalIndicatorGroup {
  readonly key: string
  readonly indicatorType: string
  readonly normalizedValue: string
  readonly displayValue: string
  readonly distinctComplaintIds: number[]
  readonly complaintCount: number
  readonly occurrenceCount: number
  readonly firstSeenAt: string | null
  readonly lastSeenAt: string | null
  readonly extractionMethods: string[]
}

/**
 * Pure defanging helper for non-clickable display of suspicious values.
 * Kept independent of mock modules so API mode has zero mock imports.
 */
export function defangApiIndicator(raw: string): string {
  return String(raw ?? '')
    .replace(/^https:\/\//i, 'hxxps://')
    .replace(/^http:\/\//i, 'hxxp://')
    .replace(/\./g, '[.]')
}

export function encodeApiIndicatorKey(
  indicatorType: string,
  normalizedValue: string,
): string {
  const payload = JSON.stringify([indicatorType, normalizedValue])
  const bytes = new TextEncoder().encode(payload)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeApiIndicatorKey(
  encoded: string,
): { indicatorType: string; normalizedValue: string } | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const mod = padded.length % 4
    const base64 = mod ? padded + '='.repeat(4 - mod) : padded
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const parsed = JSON.parse(new TextDecoder().decode(bytes))
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      parsed[0].trim().length > 0 &&
      typeof parsed[1] === 'string'
    ) {
      return { indicatorType: parsed[0], normalizedValue: parsed[1] }
    }
    return null
  } catch {
    return null
  }
}

export function mapBackendIndicatorDto(
  dto: BackendIndicatorDto,
): ApiIndicatorOccurrence {
  return {
    id: dto.id,
    complaintId: dto.complaint_id,
    indicatorType: dto.indicator_type,
    value: dto.value,
    normalizedValue: dto.normalized_value,
    extractionMethod: dto.extraction_method,
    createdAt: dto.created_at,
  }
}

export function mapBackendIndicatorListDto(
  dto: BackendIndicatorListDto,
  skip: number,
  limit: number,
): ApiIndicatorPage {
  return {
    total: dto.total,
    skip,
    limit,
    items: dto.items.map(mapBackendIndicatorDto),
  }
}

export function mapBackendExtractionResponseDto(
  dto: BackendExtractionResponseDto,
): ApiExtractionResult {
  return {
    complaintId: dto.complaint_id,
    complaintRef: dto.complaint_ref,
    totalDetected: dto.total_detected,
    newlySaved: dto.newly_saved,
    duplicates: dto.duplicates,
    indicators: dto.indicators.map(mapBackendIndicatorDto),
  }
}

/**
 * Deterministic client-side grouping of occurrence-level rows returned by GET /api/v1/indicators/.
 * Groups strictly by (indicatorType, normalizedValue) and never merges distinct types.
 * Counts distinct complaintIds separately from total occurrence rows.
 */
export function groupApiIndicatorOccurrences(
  rows: readonly ApiIndicatorOccurrence[],
): ApiCanonicalIndicatorGroup[] {
  const groups = new Map<
    string,
    {
      indicatorType: string
      normalizedValue: string
      complaintIds: Set<number>
      occurrenceCount: number
      firstSeenAt: string | null
      lastSeenAt: string | null
      methods: Set<string>
    }
  >()

  for (const row of rows) {
    const norm = row.normalizedValue ?? row.value
    const groupKey = `${row.indicatorType}\0${norm}`
    let entry = groups.get(groupKey)
    if (!entry) {
      entry = {
        indicatorType: row.indicatorType,
        normalizedValue: norm,
        complaintIds: new Set<number>(),
        occurrenceCount: 0,
        firstSeenAt: row.createdAt,
        lastSeenAt: row.createdAt,
        methods: new Set<string>(),
      }
      groups.set(groupKey, entry)
    }
    entry.complaintIds.add(row.complaintId)
    entry.occurrenceCount += 1
    if (row.extractionMethod) entry.methods.add(row.extractionMethod)
    if (row.createdAt) {
      const ts = Date.parse(row.createdAt)
      if (!Number.isNaN(ts)) {
        if (!entry.firstSeenAt || ts < Date.parse(entry.firstSeenAt)) {
          entry.firstSeenAt = row.createdAt
        }
        if (!entry.lastSeenAt || ts > Date.parse(entry.lastSeenAt)) {
          entry.lastSeenAt = row.createdAt
        }
      }
    }
  }

  return Array.from(groups.values())
    .map((entry) => {
      const ids = Array.from(entry.complaintIds).sort((a, b) => a - b)
      return {
        key: encodeApiIndicatorKey(entry.indicatorType, entry.normalizedValue),
        indicatorType: entry.indicatorType,
        normalizedValue: entry.normalizedValue,
        displayValue: defangApiIndicator(entry.normalizedValue),
        distinctComplaintIds: ids,
        complaintCount: ids.length,
        occurrenceCount: entry.occurrenceCount,
        firstSeenAt: entry.firstSeenAt,
        lastSeenAt: entry.lastSeenAt,
        extractionMethods: Array.from(entry.methods).sort(),
      }
    })
    .sort(
      (a, b) =>
        b.complaintCount - a.complaintCount ||
        b.occurrenceCount - a.occurrenceCount ||
        a.indicatorType.localeCompare(b.indicatorType) ||
        a.normalizedValue.localeCompare(b.normalizedValue),
    )
}
