import { useEffect, useState, useSyncExternalStore } from 'react'
import { getRevision, subscribe } from '../services'

export function useMockQuery<T>(load: () => Promise<T>) {
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [state, setState] = useState<{ data?: T; error: boolean }>({
    error: false,
  })
  useEffect(() => {
    let active = true
    void load().then(
      (data) => {
        if (active) setState({ data, error: false })
      },
      () => {
        if (active) setState((previous) => ({ ...previous, error: true }))
      },
    )
    return () => {
      active = false
    }
  }, [load, revision])
  return state
}
