import { useEffect, useState, useSyncExternalStore } from 'react'
import { getRevision, services, subscribe } from '../../../../services'
import { ServiceError } from '../../../../services/contracts/service'
import type {
  AgentMonitorSnapshot,
  InvestigationOverviewItem,
} from '../../../../types/domain/models'

export function useExecutionMonitor(selectedId: string) {
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [list, setList] = useState<InvestigationOverviewItem[] | null>(null)
  const [snapshot, setSnapshot] = useState<AgentMonitorSnapshot | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    void services.agents.recover()
  }, [])

  useEffect(() => {
    let cancelled = false
    void services.investigations.overview().then(
      (rows) => {
        if (cancelled) return
        setList(rows)
        if (!selectedId && rows.length === 0) {
          setSnapshot(null)
          setError(null)
          setLoading(false)
        }
      },
      (err: unknown) => {
        if (cancelled) return
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [revision, refreshTick, selectedId])

  const effectiveId =
    selectedId ||
    list?.find((item) => item.investigation.status === 'running')?.investigation
      .id ||
    list?.[0]?.investigation.id ||
    ''

  useEffect(() => {
    if (!effectiveId) return
    let cancelled = false
    void services.agents.monitor(effectiveId).then(
      (data) => {
        if (cancelled) return
        setSnapshot(data)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setSnapshot(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [effectiveId, revision, refreshTick])

  return {
    list,
    snapshot,
    effectiveId,
    error,
    loading,
    refresh: () => {
      setLoading(true)
      setRefreshTick((tick) => tick + 1)
    },
  }
}
