import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { DashboardFilter, DashboardSummary } from '../../../types/domain/models'
import { defaultDashboardFilter } from '../utils/format'

interface DashboardState {
  sessionKey: string
  data: DashboardSummary | null
  error: ServiceError | null
  loading: boolean
  refreshing: boolean
  refreshFailed: boolean
  lastRefreshedAt: string | null
}

function emptyState(sessionKey: string): DashboardState {
  return {
    sessionKey,
    data: null,
    error: null,
    loading: true,
    refreshing: false,
    refreshFailed: false,
    lastRefreshedAt: null,
  }
}

export function useDashboardData(
  officerId: string | null,
  officerRole: string | null,
) {
  const revision = useSyncExternalStore(subscribe, getRevision)
  const sessionKey = `${officerId ?? ''}:${officerRole ?? ''}`
  const [trackedSession, setTrackedSession] = useState(sessionKey)
  const [filter, setFilterState] = useState<DashboardFilter>(
    defaultDashboardFilter,
  )
  const [refreshTick, setRefreshTick] = useState(0)
  const [state, setState] = useState<DashboardState>(() =>
    emptyState(sessionKey),
  )
  const requestSeq = useRef(0)

  // Reset filters when officer or role changes so previous session context never carries over
  if (trackedSession !== sessionKey) {
    setTrackedSession(sessionKey)
    setFilterState(defaultDashboardFilter())
    setRefreshTick(0)
  }

  useEffect(() => {
    if (!officerId || !officerRole) return
    const currentSeq = ++requestSeq.current
    const isManual = refreshTick > 0

    void services.dashboard.summary(filter).then(
      (summary) => {
        if (currentSeq !== requestSeq.current) return
        setState({
          sessionKey,
          data: summary,
          error: null,
          loading: false,
          refreshing: false,
          refreshFailed: false,
          lastRefreshedAt: summary.generatedAt,
        })
      },
      (err: unknown) => {
        if (currentSeq !== requestSeq.current) return
        const failure =
          err instanceof ServiceError ? err : new ServiceError('internal')
        setState((prev) => {
          const sameSession = prev.sessionKey === sessionKey
          return {
            sessionKey,
            data: sameSession && isManual ? prev.data : null,
            error: failure,
            loading: false,
            refreshing: false,
            refreshFailed: sameSession && isManual && prev.data !== null,
            lastRefreshedAt:
              sameSession && isManual && prev.data !== null
                ? prev.lastRefreshedAt
                : null,
          }
        })
      },
    )
    return () => {
      // Invalidates this request if dependencies change before it settles
      if (requestSeq.current === currentSeq) requestSeq.current++
    }
  }, [sessionKey, officerId, officerRole, filter, revision, refreshTick])

  const setFilter = useCallback((next: DashboardFilter) => {
    setFilterState(next)
  }, [])

  const patchFilter = useCallback((patch: Partial<DashboardFilter>) => {
    setFilterState((prev) => ({ ...prev, ...patch }))
  }, [])

  const clearFilters = useCallback(() => {
    setFilterState(defaultDashboardFilter())
  }, [])

  const refresh = useCallback(() => {
    setState((prev) =>
      prev.sessionKey === sessionKey && prev.data !== null
        ? { ...prev, refreshing: true }
        : emptyState(sessionKey),
    )
    setRefreshTick((tick) => tick + 1)
  }, [sessionKey])

  // Never surface data belonging to a previous officer session
  const safeState =
    state.sessionKey === sessionKey ? state : emptyState(sessionKey)

  return {
    filter,
    setFilter,
    patchFilter,
    clearFilters,
    refresh,
    ...safeState,
  }
}
