export type DataMode = 'mock' | 'api'

export interface RuntimeConfig {
  readonly dataMode: DataMode
  readonly apiBaseUrl: string
  readonly apiOrigin: string | null
  readonly appEnv: string
  readonly requestTimeoutMs: number
  readonly healthTimeoutMs: number
}

export class RuntimeConfigError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message)
    this.name = 'RuntimeConfigError'
  }
}

export const DEFAULT_API_BASE_URL = '/api/v1'
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000
export const DEFAULT_HEALTH_TIMEOUT_MS = 5_000

function parseTimeout(
  raw: string | undefined,
  field: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const num = Number(raw.trim())
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new RuntimeConfigError(
      field,
      `${field} must be an integer between ${min} and ${max} ms.`,
    )
  }
  return num
}

export function normalizeApiBaseUrl(raw: string | undefined): {
  apiBaseUrl: string
  apiOrigin: string | null
} {
  const value = (raw === undefined || raw.trim() === ''
    ? DEFAULT_API_BASE_URL
    : raw.trim()
  ).replace(/\/+$/, '')

  if (!value) {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL cannot be empty.',
    )
  }
  if (value.includes('?') || value.includes('#')) {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL must not contain query parameters or hash fragments.',
    )
  }
  if (/\/api\/v1\/api\/v1(\/|$)/i.test(value)) {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL contains a duplicate /api/v1 prefix.',
    )
  }

  // Relative same-origin prefix (recommended with Vite dev proxy or reverse proxy)
  if (value.startsWith('/')) {
    if (value.startsWith('//')) {
      throw new RuntimeConfigError(
        'VITE_API_BASE_URL',
        'VITE_API_BASE_URL must not use protocol-relative URLs.',
      )
    }
    return { apiBaseUrl: value, apiOrigin: null }
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL is not a valid relative path or HTTP(S) URL.',
    )
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL must use http: or https: protocol.',
    )
  }
  if (parsed.username || parsed.password) {
    throw new RuntimeConfigError(
      'VITE_API_BASE_URL',
      'VITE_API_BASE_URL must not embed credentials.',
    )
  }
  return {
    apiBaseUrl: value,
    apiOrigin: parsed.origin,
  }
}

export function parseRuntimeConfig(
  env: Record<string, string | undefined>,
): RuntimeConfig {
  const rawMode = env.VITE_DATA_MODE?.trim().toLowerCase()
  let dataMode: DataMode
  if (!rawMode) {
    dataMode = 'mock'
  } else if (rawMode === 'mock' || rawMode === 'api') {
    dataMode = rawMode
  } else {
    throw new RuntimeConfigError(
      'VITE_DATA_MODE',
      `Unsupported VITE_DATA_MODE "${env.VITE_DATA_MODE}". Expected "mock" or "api".`,
    )
  }

  const { apiBaseUrl, apiOrigin } = normalizeApiBaseUrl(env.VITE_API_BASE_URL)
  const requestTimeoutMs = parseTimeout(
    env.VITE_API_TIMEOUT_MS,
    'VITE_API_TIMEOUT_MS',
    DEFAULT_REQUEST_TIMEOUT_MS,
    1_000,
    120_000,
  )
  const healthTimeoutMs = parseTimeout(
    env.VITE_API_HEALTH_TIMEOUT_MS,
    'VITE_API_HEALTH_TIMEOUT_MS',
    DEFAULT_HEALTH_TIMEOUT_MS,
    1_000,
    30_000,
  )

  return Object.freeze({
    dataMode,
    apiBaseUrl,
    apiOrigin,
    appEnv: env.MODE || 'development',
    requestTimeoutMs,
    healthTimeoutMs,
  })
}

let cachedConfig: RuntimeConfig | null = null
let cachedError: RuntimeConfigError | null = null

try {
  cachedConfig = parseRuntimeConfig(import.meta.env as Record<string, string | undefined>)
} catch (cause) {
  cachedError =
    cause instanceof RuntimeConfigError
      ? cause
      : new RuntimeConfigError('runtime', 'Invalid frontend runtime configuration.')
}

export const runtimeConfigError: RuntimeConfigError | null = cachedError
export const runtimeConfig: RuntimeConfig =
  cachedConfig ??
  Object.freeze({
    dataMode: 'mock',
    apiBaseUrl: DEFAULT_API_BASE_URL,
    apiOrigin: null,
    appEnv: 'development',
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    healthTimeoutMs: DEFAULT_HEALTH_TIMEOUT_MS,
  })
