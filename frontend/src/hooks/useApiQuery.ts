import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../store/auth'
import { apiErrorTranslationKey } from '../features/complaints/connected/apiErrorText'

export interface ApiQueryState<T> {
  data: T | null
  loading: boolean
  errorKey: string | null
  reload: () => void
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
): ApiQueryState<T> {
  const officerKey = useAuth((s) => s.officer?.id ?? '')
  const [tick, setTick] = useState(0)
  const fullKey = `${officerKey}\0${cacheKey}\0${tick}`

  const [state, setState] = useState<{
    completedKey: string
    data: T | null
    errorKey: string | null
  }>({ completedKey: '', data: null, errorKey: null })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let active = true
    fetcher(controller.signal).then(
      (data) => {
        if (!active || controller.signal.aborted) return
        setState({ completedKey: fullKey, data, errorKey: null })
      },
      (err) => {
        if (!active || controller.signal.aborted) return
        setState({
          completedKey: fullKey,
          data: null,
          errorKey: apiErrorTranslationKey(err),
        })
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
  return {
    data: isCurrent ? state.data : null,
    loading: !isCurrent,
    errorKey: isCurrent ? state.errorKey : null,
    reload,
  }
}
