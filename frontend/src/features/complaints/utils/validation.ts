import type { TFunction } from 'i18next'
import type {
  BulkImportRowInput,
  Complaint,
  ComplaintCategory,
  ComplaintSource,
} from '../../../types/domain/models'
import {
  isValidIsoOrDateInput,
  normalizeCategory,
  normalizeDistrict,
  normalizeLanguage,
  normalizeSource,
  validateComplaintFields,
} from '../../../services/mock/complaintValidation'

export type ImportFieldKey =
  | 'reference'
  | 'description'
  | 'district'
  | 'category'
  | 'source'
  | 'language'
  | 'createdAt'

export const IMPORT_FIELDS: {
  key: ImportFieldKey
  required: boolean
}[] = [
  { key: 'reference', required: true },
  { key: 'description', required: true },
  { key: 'district', required: true },
  { key: 'category', required: false },
  { key: 'source', required: false },
  { key: 'language', required: false },
  { key: 'createdAt', required: false },
]

export type ColumnMapping = Partial<Record<ImportFieldKey, number>>

const headerAliases: Record<ImportFieldKey, readonly string[]> = {
  reference: [
    'complaint_ref',
    'complaint ref',
    'reference',
    'ref',
    'complaint_id',
    'complaint id',
    'ticket_id',
    'id',
  ],
  description: [
    'description',
    'narrative',
    'complaint_description',
    'complaint text',
    'details',
    'summary',
    'text',
  ],
  district: ['district', 'location', 'city', 'region', 'tn_district'],
  category: ['category', 'complaint_category', 'fraud_type', 'type', 'offence'],
  source: ['source', 'channel', 'origin', 'entry_source'],
  language: ['language', 'lang', 'narrative_language'],
  createdAt: [
    'created_at',
    'createdat',
    'date',
    'received_date',
    'complaint_date',
    'reported_at',
    'timestamp',
  ],
}

export function suggestColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {}
  const used = new Set<number>()
  const normalizedHeaders = headers.map((header) =>
    header.trim().toLowerCase().replace(/[\s-]+/g, '_'),
  )
  const normalizedSpaceHeaders = headers.map((header) =>
    header.trim().toLowerCase().replace(/[_-]+/g, ' '),
  )

  for (const field of IMPORT_FIELDS) {
    const aliases = headerAliases[field.key]
    for (let i = 0; i < headers.length; i++) {
      if (used.has(i)) continue
      const h1 = normalizedHeaders[i]
      const h2 = normalizedSpaceHeaders[i]
      if (aliases.includes(h1) || aliases.includes(h2)) {
        mapping[field.key] = i
        used.add(i)
        break
      }
    }
  }
  return mapping
}

export function validateColumnMapping(mapping: ColumnMapping): {
  missing: ImportFieldKey[]
  duplicateColumns: number[]
} {
  const missing: ImportFieldKey[] = []
  const seen = new Map<number, number>()
  for (const field of IMPORT_FIELDS) {
    const colIndex = mapping[field.key]
    if (colIndex === undefined || colIndex < 0) {
      if (field.required) missing.push(field.key)
    } else {
      seen.set(colIndex, (seen.get(colIndex) ?? 0) + 1)
    }
  }
  const duplicateColumns = Array.from(seen.entries())
    .filter(([, count]) => count > 1)
    .map(([colIndex]) => colIndex)
  return { missing, duplicateColumns }
}

export interface ValidatedImportRow {
  rowNumber: number
  reference: string
  district: string
  categoryRaw: string
  dateRaw: string
  status: 'valid' | 'invalid' | 'duplicate'
  errors: string[]
  input: BulkImportRowInput | null
}

export function translateValidationCode(
  field: string,
  code: string,
  t: TFunction,
): string {
  const key = `complaints.validation.${field}_${code}`
  return t(key, { defaultValue: `${field}: ${code}` })
}

export interface RawSheetRow {
  rowNumber: number
  values: string[]
  hasFormula: boolean
  formulaColumns: number[]
}

export function validateImportRows(
  rows: RawSheetRow[],
  mapping: ColumnMapping,
  existingReferences: Set<string>,
  t: TFunction,
): ValidatedImportRow[] {
  const batchSeen = new Set<string>()
  const output: ValidatedImportRow[] = []

  const read = (row: RawSheetRow, field: ImportFieldKey): string => {
    const idx = mapping[field]
    if (idx === undefined || idx < 0) return ''
    return row.values[idx] ?? ''
  }

  for (const row of rows) {
    const errors: string[] = []
    const referenceRaw = read(row, 'reference').trim()
    const descriptionRaw = read(row, 'description')
    const districtRaw = read(row, 'district').trim()
    const categoryRaw = read(row, 'category').trim()
    const sourceRaw = read(row, 'source').trim()
    const languageRaw = read(row, 'language').trim()
    const dateRaw = read(row, 'createdAt').trim()

    const mappedIndices = new Set(
      Object.values(mapping).filter(
        (idx): idx is number => typeof idx === 'number' && idx >= 0,
      ),
    )
    const formulaHit = row.formulaColumns.some((col) => mappedIndices.has(col))
    if (formulaHit) {
      errors.push(t('complaints.import.formulaCellFlag'))
    }

    const categoryNormalized = normalizeCategory(categoryRaw)
    const sourceNormalized = normalizeSource(sourceRaw)
    const languageNormalized = normalizeLanguage(languageRaw)
    const districtNormalized = normalizeDistrict(districtRaw)
    const isoDate = dateRaw ? isValidIsoOrDateInput(dateRaw) : undefined

    const fieldErrors = validateComplaintFields({
      reference: referenceRaw,
      description: descriptionRaw,
      district: districtRaw,
      category: categoryNormalized === 'invalid' ? '__invalid__' : categoryNormalized,
      source: sourceNormalized === 'invalid' ? '__invalid__' : sourceNormalized,
      language:
        languageNormalized === 'invalid' ? '__invalid__' : languageNormalized,
      createdAt: dateRaw ? (isoDate ?? '__invalid__') : undefined,
    })

    for (const [field, code] of Object.entries(fieldErrors)) {
      errors.push(translateValidationCode(field, code, t))
    }

    if (errors.length > 0) {
      output.push({
        rowNumber: row.rowNumber,
        reference: referenceRaw,
        district: districtRaw,
        categoryRaw,
        dateRaw,
        status: 'invalid',
        errors,
        input: null,
      })
      continue
    }

    const refLower = referenceRaw.toLowerCase()
    if (existingReferences.has(refLower)) {
      output.push({
        rowNumber: row.rowNumber,
        reference: referenceRaw,
        district: districtNormalized ?? districtRaw,
        categoryRaw: (categoryNormalized as ComplaintCategory | null) ?? '',
        dateRaw: isoDate ?? '',
        status: 'duplicate',
        errors: [t('complaints.validation.reference_duplicate_existing')],
        input: null,
      })
      continue
    }
    if (batchSeen.has(refLower)) {
      output.push({
        rowNumber: row.rowNumber,
        reference: referenceRaw,
        district: districtNormalized ?? districtRaw,
        categoryRaw: (categoryNormalized as ComplaintCategory | null) ?? '',
        dateRaw: isoDate ?? '',
        status: 'duplicate',
        errors: [t('complaints.validation.reference_duplicate_batch')],
        input: null,
      })
      continue
    }

    batchSeen.add(refLower)
    output.push({
      rowNumber: row.rowNumber,
      reference: referenceRaw,
      district: districtNormalized ?? districtRaw,
      categoryRaw: (categoryNormalized as ComplaintCategory | null) ?? '',
      dateRaw: isoDate ?? '',
      status: 'valid',
      errors: [],
      input: {
        rowNumber: row.rowNumber,
        reference: referenceRaw,
        description: descriptionRaw,
        district: districtNormalized ?? districtRaw,
        category: categoryNormalized as ComplaintCategory | null,
        source: sourceNormalized as ComplaintSource,
        language: languageNormalized as Complaint['language'],
        ...(isoDate ? { createdAt: isoDate } : {}),
      },
    })
  }

  return output
}
