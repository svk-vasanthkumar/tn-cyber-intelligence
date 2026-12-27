import { useEffect, useState, useSyncExternalStore } from 'react'
import { getRevision, services, subscribe } from '../../../../services'
import {
  ServiceError,
  type SpecialistResultResponse,
} from '../../../../services/contracts/service'
import type {
  InvestigationIntelligenceOverview,
  SpecialistAgent,
} from '../../../../types/domain/models'

export function useIntelligenceOverview(investigationId: string) {
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [data, setData] = useState<InvestigationIntelligenceOverview | null>(
    null,
  )
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.intelligence.overview(investigationId).then(
      (res) => {
        if (cancelled) return
        setData(res)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setData(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [investigationId, revision])

  return { data, error, loading }
}

export function useSpecialistResult(
  investigationId: string,
  agent: SpecialistAgent,
) {
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [data, setData] = useState<SpecialistResultResponse | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.intelligence.result(investigationId, agent).then(
      (res) => {
        if (cancelled) return
        setData(res)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setData(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [investigationId, agent, revision])

  return { data, error, loading }
}
