import type { SystemDiagnosticsInfo } from '../../../types/domain/models'

/**
 * Verified read-only configuration snapshot from backend/app/agents/context.py.
 * Never claims the model is loaded or measures uncollected host telemetry.
 */
export const AI_CONFIGURATION_SNAPSHOT: SystemDiagnosticsInfo['aiConfig'] = {
  model: 'tn-cyber-ai',
  host: '127.0.0.1',
  port: 11434,
  timeoutSeconds: 45,
  timeoutRange: '1–120 s (TN_OLLAMA_TIMEOUT)',
  keepAliveSeconds: 0,
  keepAliveRange: '0–300 s (TN_OLLAMA_KEEP_ALIVE)',
  numCtx: 2048,
  numThread: 4,
  numPredict: 512,
  numGpu: 0,
  temperature: 0.1,
  maxInputBytes: 1152,
  concurrencyGuard: 'Non-blocking threading.Lock (_gate)',
  fallbackPolicy: 'Deterministic extraction & rule-based classification',
  sourceFile: 'backend/app/agents/context.py',
}

/**
 * Verified read-only target configuration from backend/app/core/config.py & security.py.
 */
export const BACKEND_TARGET_CONFIG: SystemDiagnosticsInfo['backendTarget'] = {
  projectName: 'TN Cyber Intelligence',
  projectVersion: '1.0.0',
  apiPrefix: '/api/v1',
  maxUploadSizeBytes: 5 * 1024 * 1024,
  maxUploadRows: 5000,
  allowedExtensions: ['.csv', '.xlsx'],
  tokenMinutesDefault: 60,
  sourceFile: 'backend/app/core/config.py',
}

function checkLocalStorage(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    const probeKey = '__tnci_storage_probe__'
    localStorage.setItem(probeKey, '1')
    const ok = localStorage.getItem(probeKey) === '1'
    localStorage.removeItem(probeKey)
    return ok
  } catch {
    return false
  }
}

export async function collectSystemDiagnostics(): Promise<SystemDiagnosticsInfo> {
  let storageEstimate: { usageBytes: number; quotaBytes: number } | null = null
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate()
      if (
        typeof est.usage === 'number' &&
        typeof est.quota === 'number'
      ) {
        storageEstimate = {
          usageBytes: est.usage,
          quotaBytes: est.quota,
        }
      }
    }
  } catch {
    storageEstimate = null
  }

  return {
    checkedAt: new Date().toISOString(),
    browser: {
      localStorageAvailable: checkLocalStorage(),
      webCryptoAvailable: Boolean(globalThis.crypto?.subtle),
      webLocksAvailable: Boolean(
        typeof navigator !== 'undefined' && navigator.locks,
      ),
      storageEstimate,
    },
    aiConfig: AI_CONFIGURATION_SNAPSHOT,
    backendTarget: BACKEND_TARGET_CONFIG,
  }
}
