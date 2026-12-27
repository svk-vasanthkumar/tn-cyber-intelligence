import { ServiceError, type ErrorCode } from '../contracts/service'

export type ApiErrorKind =
  | 'http_error'
  | 'network_error'
  | 'timeout'
  | 'cancelled'
  | 'invalid_response'
  | 'unsupported_content_type'
  | 'not_integrated'

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number,
    readonly serviceCode: ErrorCode,
    message: string,
    readonly fields?: Readonly<Record<string, string>>,
  ) {
    super(message)
    this.name = 'ApiError'
  }

  toServiceError(): ServiceError {
    return new ServiceError(this.serviceCode, this.fields)
  }
}

export function statusToServiceCode(status: number): ErrorCode {
  switch (status) {
    case 400:
      return 'bad_request'
    case 401:
      return 'unauthorised'
    case 403:
      return 'forbidden'
    case 404:
      return 'not_found'
    case 409:
      return 'conflict'
    case 422:
      return 'validation'
    case 429:
      return 'rate_limited'
    case 501:
      return 'not_integrated'
    case 502:
    case 503:
      return 'unavailable'
    case 504:
      return 'timeout'
    default:
      return status >= 500 ? 'internal' : 'bad_request'
  }
}

function safeMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return 'The backend rejected the request as invalid.'
    case 401:
      return 'Authentication is required.'
    case 403:
      return 'You do not have permission for that operation.'
    case 404:
      return 'The requested backend resource was not found.'
    case 409:
      return 'The request conflicted with existing backend records.'
    case 422:
      return 'Check the submitted fields and try again.'
    case 429:
      return 'Too many requests. Please wait before retrying.'
    case 501:
      return 'This feature is not yet integrated with the real backend API.'
    case 502:
      return 'The API gateway could not reach the backend service.'
    case 503:
      return 'The backend service is temporarily unavailable.'
    case 504:
      return 'The backend gateway timed out.'
    default:
      return status >= 500
        ? 'The backend encountered an internal error.'
        : 'The backend request could not be completed.'
  }
}

/**
 * Parse FastAPI error payloads safely without surfacing raw tracebacks.
 * Supports:
 *  - Custom backend 422 shape (backend/main.py): { detail: "Invalid request", fields: [["body", "username"]] }
 *  - Standard FastAPI 422 shape: { detail: [{ loc: ["body", "username"], msg: "..." }] }
 *  - Plain { detail: "Message" }
 */
export function parseFastApiErrorBody(
  status: number,
  body: unknown,
): { message: string; fields?: Record<string, string> } {
  const fallback = safeMessageForStatus(status)
  if (!body || typeof body !== 'object') {
    return { message: fallback }
  }
  const record = body as Record<string, unknown>
  const fields: Record<string, string> = {}

  if (Array.isArray(record.fields)) {
    for (const loc of record.fields) {
      if (Array.isArray(loc) && loc.length > 0) {
        const key = String(loc[loc.length - 1] ?? '').trim()
        if (key && key !== 'body' && key !== 'query' && key !== 'path') {
          fields[key] = 'invalid'
        }
      }
    }
  }

  if (Array.isArray(record.detail)) {
    for (const item of record.detail) {
      if (item && typeof item === 'object') {
        const entry = item as Record<string, unknown>
        if (Array.isArray(entry.loc) && entry.loc.length > 0) {
          const key = String(entry.loc[entry.loc.length - 1] ?? '').trim()
          if (key) {
            fields[key] =
              typeof entry.msg === 'string' && entry.msg.length <= 160
                ? entry.msg
                : 'invalid'
          }
        }
      }
    }
  }

  const message =
    typeof record.detail === 'string' &&
    record.detail.trim().length > 0 &&
    record.detail.length <= 200 &&
    !/traceback|exception|sqlalchemy|sqlite/i.test(record.detail)
      ? record.detail.trim()
      : fallback

  return Object.keys(fields).length > 0 ? { message, fields } : { message }
}

export async function normalizeHttpError(response: Response): Promise<ApiError> {
  const contentType = response.headers.get('content-type') ?? ''
  let parsed: unknown = null
  if (contentType.toLowerCase().includes('application/json')) {
    try {
      parsed = await response.json()
    } catch {
      parsed = null
    }
  }
  const { message, fields } = parseFastApiErrorBody(response.status, parsed)
  return new ApiError(
    'http_error',
    response.status,
    statusToServiceCode(response.status),
    message,
    fields,
  )
}

export function normalizeTransportError(
  error: unknown,
  timedOut: boolean,
  callerAborted: boolean,
): ApiError {
  if (error instanceof ApiError) return error
  if (timedOut) {
    return new ApiError(
      'timeout',
      504,
      'timeout',
      'The backend request timed out.',
    )
  }
  if (
    callerAborted ||
    (error instanceof DOMException && error.name === 'AbortError')
  ) {
    return new ApiError(
      'cancelled',
      499,
      'cancelled',
      'The request was cancelled.',
    )
  }
  return new ApiError(
    'network_error',
    0,
    'unavailable',
    'Backend service is unreachable.',
  )
}
