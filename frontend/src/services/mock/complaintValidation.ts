import {
  categories,
  type Complaint,
  type ComplaintCategory,
  type ComplaintSource,
} from '../../types/domain/models'

export const COMPLAINT_LIMITS = {
  referenceMax: 100,
  descriptionMin: 10,
  descriptionMax: 50000,
  districtMax: 100,
  maxImportFileBytes: 5 * 1024 * 1024,
  maxImportRows: 1000,
  maxExpandedXlsxBytes: 25 * 1024 * 1024,
} as const

export const TAMIL_NADU_DISTRICTS: readonly string[] = [
  'Ariyalur',
  'Chengalpattu',
  'Chennai',
  'Coimbatore',
  'Cuddalore',
  'Dharmapuri',
  'Dindigul',
  'Erode',
  'Kallakurichi',
  'Kancheepuram',
  'Karur',
  'Krishnagiri',
  'Madurai',
  'Mayiladuthurai',
  'Nagapattinam',
  'Namakkal',
  'Nilgiris',
  'Perambalur',
  'Pudukkottai',
  'Ramanathapuram',
  'Ranipet',
  'Salem',
  'Sivaganga',
  'Tenkasi',
  'Thanjavur',
  'Theni',
  'Thoothukudi',
  'Tiruchirappalli',
  'Tirunelveli',
  'Tirupathur',
  'Tiruppur',
  'Tiruvallur',
  'Tiruvannamalai',
  'Tiruvarur',
  'Vellore',
  'Viluppuram',
  'Virudhunagar',
  'Kanyakumari',
]

const districtLookup = new Map(
  TAMIL_NADU_DISTRICTS.map((name) => [name.toLowerCase(), name]),
)

const categoryAliases: Record<string, ComplaintCategory> = {
  banking: 'banking',
  'banking fraud': 'banking',
  'bank fraud': 'banking',
  kyc: 'kyc',
  'kyc phishing': 'kyc',
  phishing: 'kyc',
  investment: 'investment',
  'investment fraud': 'investment',
  'investment scam': 'investment',
  jobs: 'jobs',
  job: 'jobs',
  'job fraud': 'jobs',
  'job scam': 'jobs',
  shopping: 'shopping',
  'shopping fraud': 'shopping',
  'e-commerce fraud': 'shopping',
  impersonation: 'impersonation',
  'identity theft': 'impersonation',
  'digital-arrest': 'digital-arrest',
  'digital arrest': 'digital-arrest',
  loan: 'loan',
  'loan app scam': 'loan',
  'loan fraud': 'loan',
  messaging: 'messaging',
  'messaging scam': 'messaging',
  'payment fraud': 'banking',
}

export const validSources: readonly ComplaintSource[] = [
  'manual',
  'import',
  'synthetic',
]

export const validLanguages: readonly Complaint['language'][] = [
  'en',
  'ta',
  'tanglish',
]

export function normalizeDistrict(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  return districtLookup.get(trimmed.toLowerCase()) ?? null
}

export function normalizeCategory(
  raw: string | null | undefined,
): ComplaintCategory | null | 'invalid' {
  if (raw === null || raw === undefined) return null
  const trimmed = String(raw).trim()
  if (!trimmed || trimmed.toLowerCase() === 'unclassified') return null
  const mapped = categoryAliases[trimmed.toLowerCase()]
  if (mapped) return mapped
  if (categories.includes(trimmed as ComplaintCategory)) {
    return trimmed as ComplaintCategory
  }
  return 'invalid'
}

export function normalizeSource(
  raw: string | null | undefined,
): ComplaintSource | 'invalid' {
  const trimmed = (raw ?? '').trim().toLowerCase()
  if (!trimmed) return 'import'
  if (trimmed === 'bulk_upload' || trimmed === 'csv' || trimmed === 'xlsx') {
    return 'import'
  }
  if (validSources.includes(trimmed as ComplaintSource)) {
    return trimmed as ComplaintSource
  }
  return 'invalid'
}

export function normalizeLanguage(
  raw: string | null | undefined,
): Complaint['language'] | 'invalid' {
  const trimmed = (raw ?? '').trim().toLowerCase()
  if (!trimmed || trimmed === 'english') return 'en'
  if (trimmed === 'tamil') return 'ta'
  if (validLanguages.includes(trimmed as Complaint['language'])) {
    return trimmed as Complaint['language']
  }
  return 'invalid'
}

export function isValidIsoOrDateInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (isoMatch) {
    const [, yStr, mStr, dStr] = isoMatch
    const y = Number(yStr)
    const m = Number(mStr)
    const d = Number(dStr)
    const dt = new Date(Date.UTC(y, m - 1, d, 6, 30))
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      return null
    }
    return dt.toISOString()
  }
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed)
  if (dmyMatch) {
    const [, dStr, mStr, yStr] = dmyMatch
    const y = Number(yStr)
    const m = Number(mStr)
    const d = Number(dStr)
    const dt = new Date(Date.UTC(y, m - 1, d, 6, 30))
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      return null
    }
    return dt.toISOString()
  }
  const parsed = Date.parse(trimmed)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

export function validateComplaintFields(input: {
  reference: unknown
  description: unknown
  district: unknown
  category: unknown
  source: unknown
  language: unknown
  createdAt?: unknown
}): Record<string, string> {
  const fields: Record<string, string> = {}

  const reference =
    typeof input.reference === 'string' ? input.reference.trim() : ''
  if (!reference) fields.reference = 'required'
  else if (reference.length > COMPLAINT_LIMITS.referenceMax) {
    fields.reference = 'maxLength'
  }

  const description =
    typeof input.description === 'string' ? input.description : ''
  if (!description.trim()) fields.description = 'required'
  else if (description.trim().length < COMPLAINT_LIMITS.descriptionMin) {
    fields.description = 'minLength'
  } else if (description.length > COMPLAINT_LIMITS.descriptionMax) {
    fields.description = 'maxLength'
  }

  const district =
    typeof input.district === 'string' ? input.district.trim() : ''
  if (!district) fields.district = 'required'
  else if (district.length > COMPLAINT_LIMITS.districtMax) {
    fields.district = 'maxLength'
  } else if (!normalizeDistrict(district)) {
    fields.district = 'unsupportedDistrict'
  }

  if (
    input.category !== null &&
    input.category !== undefined &&
    input.category !== '' &&
    !categories.includes(input.category as ComplaintCategory)
  ) {
    fields.category = 'unsupportedCategory'
  }

  if (!validSources.includes(input.source as ComplaintSource)) {
    fields.source = 'invalidSource'
  }

  if (!validLanguages.includes(input.language as Complaint['language'])) {
    fields.language = 'invalidLanguage'
  }

  if (input.createdAt !== undefined && input.createdAt !== null && input.createdAt !== '') {
    if (
      typeof input.createdAt !== 'string' ||
      !isValidIsoOrDateInput(input.createdAt)
    ) {
      fields.createdAt = 'invalidDate'
    }
  }

  return fields
}

export function defangIndicator(value: string): string {
  return value
    .replace(/^https?:\/\//i, (scheme) =>
      scheme.toLowerCase().startsWith('https') ? 'hxxps://' : 'hxxp://',
    )
    .replace(/\./g, '[.]')
}
