import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useOutletContext } from 'react-router-dom'
import { Button, Switch } from '../ui/Controls'
import { Card, EmptyState } from '../ui/Display'
import { Drawer } from '../ui/Overlays'
import { PageHeader } from '../ui/Navigation'

import { notices, type NotificationState } from '../../hooks/useNotifications'

function NoticeList({
  state,
  onFollow,
}: {
  state: NotificationState
  onFollow?: () => void
}) {
  const { t } = useTranslation()
  const [onlyUnread, setOnlyUnread] = useState(false)
  const visible = notices.filter(
    (item) => !onlyUnread || !state.read.includes(item.id),
  )
  return (
    <div className="stack">
      <div className="row justify-between">
        <Switch
          label={t('shell.showUnread')}
          checked={onlyUnread}
          onChange={(event) => setOnlyUnread(event.target.checked)}
        />
        <Button tone="outline" onClick={state.markAll} disabled={!state.unread}>
          {t('shell.markAll')}
        </Button>
      </div>
      <small role="status">
        {t('shell.unreadCount', { count: state.unread })}
      </small>
      {visible.length ? (
        <ul className="shell-notices">
          {visible.map((item) => {
            const isRead = state.read.includes(item.id)
            return (
              <li key={item.id}>
                <div>
                  <Link
                    to={item.route}
                    onClick={() => {
                      state.mark(item.id)
                      onFollow?.()
                    }}
                  >
                    {t('shell.' + item.id)}
                  </Link>
                  <small>{t(isRead ? 'shell.read' : 'shell.unread')}</small>
                </div>
                {!isRead && (
                  <Button tone="outline" onClick={() => state.mark(item.id)}>
                    {t('shell.markRead')}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState title={t('shell.noNotifications')} />
      )}
    </div>
  )
}

export function NotificationPanel({
  open,
  onClose,
  state,
}: {
  open: boolean
  onClose: () => void
  state: NotificationState
}) {
  const { t } = useTranslation()
  return (
    <Drawer open={open} onClose={onClose} title={t('shell.notifications')}>
      <small>{t('synthetic')}</small>
      <NoticeList state={state} onFollow={onClose} />
      <Link to="/notifications" onClick={onClose}>
        {t('shell.allNotifications')}
      </Link>
    </Drawer>
  )
}

export function NotificationsPage() {
  const { t } = useTranslation()
  const state = useOutletContext<NotificationState>()
  return (
    <>
      <PageHeader
        title={t('shell.notifications')}
        description={t('synthetic')}
      />
      <Card className="shell-panel">
        <NoticeList state={state} />
      </Card>
    </>
  )
}
