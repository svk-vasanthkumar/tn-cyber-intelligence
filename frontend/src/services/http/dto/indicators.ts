import { ApiError } from '../errors'

export const BACKEND_INDICATOR_TYPES = [
  'url',
  'domain',
  'ip_address',
  'email',
  'phone',
  'upi',
  'ethereum_candidate',
  'bitcoin_candidate',
  'social_profile',
  'messaging_link',
  'instagram_handle',
  'facebook_profile',
  'telegram_handle',
  'whatsapp_link',
  'payment_link',
] as const

export type BackendIndicatorType = (typeof BACKEND_INDICATOR_TYPES)[number]

export interface BackendIndicatorDto {
  id: number
  complaint_id: number
  indicator_type: string
  value: string
  normalized_value: string | null
  extraction_method: string
  created_at: string
}

export interface BackendIndicatorListDto {
  total: number
  items: BackendIndicatorDto[]
}

export interface BackendExtractionResponseDto {
  complaint_id: number
  complaint_ref: string
  total_detected: number
  newly_saved: number
  duplicates: number
  indicators: BackendIndicatorDto[]
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

export function validateBackendIndicatorDto(raw: unknown): BackendIndicatorDto {
  if (!isRecord(raw)) invalidResponse('Indicator payload must be an object.')
  if (!isPositiveInt(raw.id)) invalidResponse('Indicator id must be a positive integer.')
  if (!isPositiveInt(raw.complaint_id)) invalidResponse('Indicator complaint_id must be a positive integer.')
  if (typeof raw.indicator_type !== 'string' || !raw.indicator_type.trim()) {
    invalidResponse('Indicator type must be a non-empty string.')
  }
  if (typeof raw.value !== 'string') invalidResponse('Indicator value must be a string.')
  if (raw.normalized_value !== null && raw.normalized_value !== undefined && typeof raw.normalized_value !== 'string') {
    invalidResponse('Indicator normalized_value must be a string or null.')
  }
  if (typeof raw.extraction_method !== 'string') {
    invalidResponse('Indicator extraction_method must be a string.')
  }
  if (typeof raw.created_at !== 'string' || Number.isNaN(Date.parse(raw.created_at))) {
    invalidResponse('Indicator created_at timestamp is invalid.')
  }
  return {
    id: raw.id,
    complaint_id: raw.complaint_id,
    indicator_type: raw.indicator_type,
    value: raw.value,
    normalized_value: raw.normalized_value ?? null,
    extraction_method: raw.extraction_method,
    created_at: raw.created_at,
  }
}

export function validateBackendIndicatorListDto(raw: unknown): BackendIndicatorListDto {
  if (!isRecord(raw)) invalidResponse('Indicator list payload must be an object.')
  if (!isNonNegativeInt(raw.total)) invalidResponse('Indicator list total must be a non-negative integer.')
  if (!Array.isArray(raw.items)) invalidResponse('Indicator list items must be an array.')
  return {
    total: raw.total,
    items: raw.items.map(validateBackendIndicatorDto),
  }
}

export function validateBackendExtractionResponseDto(raw: unknown): BackendExtractionResponseDto {
  if (!isRecord(raw)) invalidResponse('Extraction response must be an object.')
  if (!isPositiveInt(raw.complaint_id)) invalidResponse('Extraction complaint_id must be a positive integer.')
  if (typeof raw.complaint_ref !== 'string' || !raw.complaint_ref.trim()) {
    invalidResponse('Extraction complaint_ref must be a non-empty string.')
  }
  if (!isNonNegativeInt(raw.total_detected)) invalidResponse('Extraction total_detected must be a non-negative integer.')
  if (!isNonNegativeInt(raw.newly_saved)) invalidResponse('Extraction newly_saved must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicates)) invalidResponse('Extraction duplicates must be a non-negative integer.')
  if (!Array.isArray(raw.indicators)) invalidResponse('Extraction indicators must be an array.')
  return {
    complaint_id: raw.complaint_id,
    complaint_ref: raw.complaint_ref,
    total_detected: raw.total_detected,
    newly_saved: raw.newly_saved,
    duplicates: raw.duplicates,
    indicators: raw.indicators.map(validateBackendIndicatorDto),
  }
}
