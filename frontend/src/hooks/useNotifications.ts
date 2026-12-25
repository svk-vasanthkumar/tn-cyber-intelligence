import { useState } from 'react'

export const notices = [
  { id: 'sampleComplaint', route: '/complaints' },
  { id: 'sampleCluster', route: '/intelligence/correlation' },
  { id: 'sampleReport', route: '/reports' },
]

export type NotificationState = ReturnType<typeof useNotifications>

export function useNotifications() {
  const [read, setRead] = useState<string[]>([])
  function mark(id: string) {
    setRead((items) => (items.includes(id) ? items : [...items, id]))
  }
  return {
    read,
    mark,
    markAll: () => setRead(notices.map((item) => item.id)),
    unread: notices.length - read.length,
  }
}
