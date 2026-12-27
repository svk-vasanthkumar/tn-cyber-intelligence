export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type QueryParamValue = string | number | boolean | null | undefined

export type QueryParams = Record<string, QueryParamValue>

export type ApiResponseFormat = 'json' | 'blob' | 'text' | 'void'

export interface RequestOptions {
  method?: HttpMethod
  query?: QueryParams
  body?: unknown
  headers?: Record<string, string>
  responseFormat?: ApiResponseFormat
  signal?: AbortSignal
  timeoutMs?: number
  /** Defaults to true for non-public endpoints. Public endpoints like /health set false. */
  requireAuth?: boolean
}
