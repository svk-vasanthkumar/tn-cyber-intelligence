import type { RuntimeConfig } from '../../config/runtime'
import {
  ApiError,
  normalizeHttpError,
  normalizeTransportError,
} from './errors'
import { nullTokenProvider, type TokenProvider } from './tokenProvider'
import type { QueryParams, RequestOptions } from './types'

export interface ApiClient {
  request<T = unknown>(path: string, options?: RequestOptions): Promise<T>
  get<T = unknown>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>
  post<T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>
  put<T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>
  patch<T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>
  delete<T = unknown>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>
}

export function buildApiUrl(
  baseUrl: string,
  path: string,
  query?: QueryParams,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '')
  const trimmedPath = path.trim()
  if (/^https?:\/\//i.test(trimmedPath) || trimmedPath.startsWith('//')) {
    throw new ApiError(
      'http_error',
      400,
      'bad_request',
      'API client paths must be relative to the configured backend base URL.',
    )
  }
  const normalizedPath = trimmedPath.startsWith('/')
    ? trimmedPath
    : '/' + trimmedPath

  // Guard against accidental duplicate /api/v1 prefixes
  if (
    cleanBase.toLowerCase().endsWith('/api/v1') &&
    /^\/api\/v1(\/|$)/i.test(normalizedPath)
  ) {
    throw new ApiError(
      'http_error',
      400,
      'bad_request',
      'Duplicate /api/v1 prefix detected in API request path.',
    )
  }

  let url = cleanBase + normalizedPath
  if (query) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        params.set(key, String(value))
      }
    }
    const qs = params.toString()
    if (qs) url += '?' + qs
  }
  return url
}

function isSameConfiguredOrigin(config: RuntimeConfig): boolean {
  if (!config.apiOrigin) return true
  if (typeof window === 'undefined') return true
  return config.apiOrigin === window.location.origin
}

export function createApiClient(
  config: RuntimeConfig,
  tokenProvider: TokenProvider = nullTokenProvider,
): ApiClient {
  async function request<T = unknown>(
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const {
      method = 'GET',
      query,
      body,
      headers: extraHeaders,
      responseFormat = 'json',
      signal: callerSignal,
      timeoutMs = config.requestTimeoutMs,
      requireAuth = true,
    } = options

    const url = buildApiUrl(config.apiBaseUrl, path, query)
    const headers = new Headers(extraHeaders)

    const isFormData =
      typeof FormData !== 'undefined' && body instanceof FormData
    const isBinaryBody =
      (typeof Blob !== 'undefined' && body instanceof Blob) ||
      body instanceof ArrayBuffer ||
      ArrayBuffer.isView(body)

    let requestBody: BodyInit | undefined
    if (body !== undefined && method !== 'GET') {
      if (isFormData) {
        // Never set multipart Content-Type manually; Fetch attaches the boundary.
        headers.delete('Content-Type')
        requestBody = body
      } else if (isBinaryBody) {
        requestBody = body as BodyInit
      } else {
        if (!headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json')
        }
        requestBody = JSON.stringify(body)
      }
    }

    let requestEpoch: number | undefined
    if (requireAuth) {
      requestEpoch = tokenProvider.getEpoch?.()
      const token = tokenProvider.getToken()
      if (
        token &&
        token.trim().length > 0 &&
        (isSameConfiguredOrigin(config) || config.apiOrigin !== null)
      ) {
        headers.set('Authorization', `Bearer ${token.trim()}`)
      }
    }

    const controller = new AbortController()
    let timedOut = false
    let callerAborted = false

    const onCallerAbort = () => {
      callerAborted = true
      controller.abort()
    }
    if (callerSignal) {
      if (callerSignal.aborted) {
        onCallerAbort()
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true })
      }
    }

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            controller.abort()
          }, timeoutMs)
        : undefined

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      })

      if (!response.ok) {
        const normalized = await normalizeHttpError(response)
        if (response.status === 401 && requireAuth) {
          tokenProvider.onUnauthorized?.(401, requestEpoch)
        }
        throw normalized
      }

      if (responseFormat === 'void' || response.status === 204) {
        return undefined as T
      }

      if (responseFormat === 'blob') {
        return (await response.blob()) as T
      }

      if (responseFormat === 'text') {
        return (await response.text()) as T
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
      const text = await response.text()
      if (!text.trim()) {
        return undefined as T
      }
      if (!contentType.includes('application/json') && !contentType.includes('+json')) {
        throw new ApiError(
          'unsupported_content_type',
          response.status,
          'internal',
          'The backend returned an unexpected content type.',
        )
      }
      try {
        return JSON.parse(text) as T
      } catch {
        throw new ApiError(
          'invalid_response',
          response.status,
          'internal',
          'The backend returned malformed JSON.',
        )
      }
    } catch (error) {
      throw normalizeTransportError(error, timedOut, callerAborted)
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort)
      }
    }
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) =>
      request(path, { ...options, method: 'POST', body }),
    put: (path, body, options) =>
      request(path, { ...options, method: 'PUT', body }),
    patch: (path, body, options) =>
      request(path, { ...options, method: 'PATCH', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  }
}
