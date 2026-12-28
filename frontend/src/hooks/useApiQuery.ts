import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../store/auth'
import { apiErrorTranslationKey } from '../features/complaints/connected/apiErrorText'

export interface ApiQueryState<T> {
  data: T | null
  loading: boolean
  errorKey: string | null
  reload: () => void
  updatedAt?: string
}

/**
 * Lightweight API-mode async query hook scoped to the current authenticated officer.
 * Derives loading and stale-data hiding from the request key so switching accounts
 * or filters never flashes previous data and never triggers synchronous effect setState.
 */
export function useApiQuery<T>(
  cacheKey: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  enabled = true,
  retainOnRefresh = false,
): ApiQueryState<T> {
  const officerKey = useAuth((s) => s.officer?.id ?? '')
  const [tick, setTick] = useState(0)
  const scope = `${officerKey}\0${cacheKey}`
  const fullKey = `${scope}\0${tick}`

  const [state, setState] = useState<{
    completedKey: string
    data: T | null
    errorKey: string | null
    scope?: string
    updatedAt?: string
  }>({ completedKey: '', data: null, errorKey: null })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let active = true
    fetcher(controller.signal).then(
      (data) => {
        if (!active || controller.signal.aborted) return
        setState({ completedKey: fullKey, data, errorKey: null, scope, updatedAt: new Date().toISOString() })
      },
      (err) => {
        if (!active || controller.signal.aborted) return
        setState((previous) => ({
          completedKey: fullKey,
          scope,
          data: retainOnRefresh && previous.scope === scope ? previous.data : null,
          updatedAt: retainOnRefresh && previous.scope === scope ? previous.updatedAt : undefined,
          errorKey: apiErrorTranslationKey(err),
        }))
      },
    )
    return () => {
      active = false
      controller.abort()
    }
  }, [enabled, fullKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((n) => n + 1), [])

  if (!enabled) {
    return { data: null, loading: false, errorKey: null, reload }
  }

  const isCurrent = state.completedKey === fullKey
  const showData = isCurrent || (retainOnRefresh && state.scope === scope)
  return {
    data: showData ? state.data : null,
    updatedAt: showData ? state.updatedAt : undefined,
    loading: !isCurrent,
    errorKey: isCurrent ? state.errorKey : null,
    reload,
  }
}
