import { ApiError } from '../errors'

export interface BackendContextSuggestionDto {
  summary: string
  category: string
  indicators: string[]
  flags: string[]
}

export interface BackendContextResultDto {
  mode: 'ollama' | 'fallback'
  model: string
  language_hint: string
  inference_ms: number | null
  fallback_reason: string | null
  input_truncated: boolean
  json_valid: boolean | null
  suggestion: BackendContextSuggestionDto | null
}

export type BackendInvestigationResultsDto = Record<string, unknown>

export function validateBackendInvestigationResultsDto(
  raw: unknown,
): BackendInvestigationResultsDto {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ApiError(
      'invalid_response',
      502,
      'internal',
      'Investigation results payload must be an object.',
    )
  }
  return raw as BackendInvestigationResultsDto
}
