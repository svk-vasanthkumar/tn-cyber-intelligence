import { useState } from 'react'
import { services } from '../services'
import { useMockQuery } from './useMockQuery'

const load = async () =>
  (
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
}

export function useNotifications() {
  const { data = [], error } = useMockQuery(load)
  const [failure, setFailure] = useState(false)
  const [busy, setBusy] = useState(false)
  async function perform(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setFailure(false)
    } catch {
      setFailure(true)
    } finally {
      setBusy(false)
    }
  }
  return {
    notices: data,
    unread: data.filter((row) => !row.read).length,
    error: error || failure,
    busy,
    mark: (id: string) => perform(() => services.notifications.mark(id)),
    markAll: () => perform(services.notifications.markAll),
  }
}
