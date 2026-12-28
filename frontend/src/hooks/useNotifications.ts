import { useState } from 'react'
import { dataSource, services } from '../services'
import { ServiceError } from '../services/contracts/service'
import { useMockQuery } from './useMockQuery'

const load = async () =>
  dataSource === 'api'
    ? []
    : (
        await services.notifications.list({
          limit: 200,
          sort: { field: 'createdAt', direction: 'desc' },
        })
      ).items
export type NotificationState = ReturnType<typeof useNotifications>
export const noticeRoutes = {
  complaint: '/complaints',
  cluster: '/intelligence/correlation',
  report: '/reports',
  investigation: '/investigations',
}
export function noticeDestination(resource: {
  kind: keyof typeof noticeRoutes
  id: string
}) {
  return resource.kind === 'investigation'
    ? `/investigations/${encodeURIComponent(resource.id)}`
    : noticeRoutes[resource.kind]
}

export function useNotifications() {
  const { data = [], error } = useMockQuery(load)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function perform(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setFailure(null)
      return true
    } catch (cause) {
      setFailure(
        cause instanceof ServiceError
          ? cause.translationKey
          : 'mock.errors.unavailable',
      )
      return false
    } finally {
      setBusy(false)
    }
  }
  return {
    notices: data,
    unread: data.filter((row) => !row.read).length,
    error: failure ?? (error ? 'mock.errors.unavailable' : null),
    busy,
    mark: (id: string) => perform(() => services.notifications.mark(id)),
    markAll: () => perform(services.notifications.markAll),
  }
}
