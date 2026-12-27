import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { Button, SearchInput, Select, Switch } from '../ui/Controls'
import { Alert, Card, EmptyState } from '../ui/Display'
import { Drawer } from '../ui/Overlays'
import { PageHeader } from '../ui/Navigation'
import { formatIstDateTime } from '../../features/dashboard/utils/format'

import {
  noticeDestination,
  type NotificationState,
} from '../../hooks/useNotifications'

type NoticeCategory = 'all' | 'investigation' | 'review' | 'complaint' | 'cluster' | 'report'

function categorize(label: string, kind: string): Exclude<NoticeCategory, 'all'> {
  if (label.startsWith('review')) return 'review'
  if (label.startsWith('execution') || kind === 'investigation') return 'investigation'
  if (kind === 'complaint') return 'complaint'
  if (kind === 'cluster') return 'cluster'
  return 'report'
}

function NoticeList({
  state,
  onFollow,
  expanded = false,
}: {
  state: NotificationState
  onFollow?: () => void
  expanded?: boolean
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all')
  const [category, setCategory] = useState<NoticeCategory>('all')
  const [search, setSearch] = useState('')

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return state.notices.filter((item) => {
      if (expanded) {
        if (readFilter === 'unread' && item.read) return false
        if (readFilter === 'read' && !item.read) return false
      } else if (onlyUnread && item.read) {
        return false
      }
      const cat = categorize(item.label, item.resource.kind)
      if (category !== 'all' && cat !== category) return false
      if (needle) {
        const text = `${t('shell.' + item.label)} ${item.resource.id} ${cat}`.toLowerCase()
        if (!text.includes(needle)) return false
      }
      return true
    })
  }, [state.notices, expanded, readFilter, onlyUnread, category, search, t])

  return (
    <div className="stack">
      {expanded ? (
        <div className="adm-filters">
          <SearchInput
            label={t('admin.notifications.searchLabel')}
            value={search}
            onValue={setSearch}
          />
          <Select
            label={t('admin.notifications.statusFilter')}
            value={readFilter}
            onChange={(event) =>
              setReadFilter(event.target.value as 'all' | 'unread' | 'read')
            }
          >
            <option value="all">{t('admin.notifications.all')}</option>
            <option value="unread">{t('shell.unread')}</option>
            <option value="read">{t('shell.read')}</option>
          </Select>
          <Select
            label={t('admin.notifications.category')}
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as NoticeCategory)
            }
          >
            <option value="all">{t('admin.notifications.allCategories')}</option>
            <option value="investigation">
              {t('admin.notifications.categories.investigation')}
            </option>
            <option value="review">
              {t('admin.notifications.categories.review')}
            </option>
            <option value="complaint">
              {t('admin.notifications.categories.complaint')}
            </option>
            <option value="cluster">
              {t('admin.notifications.categories.cluster')}
            </option>
            <option value="report">
              {t('admin.notifications.categories.report')}
            </option>
          </Select>
          <Button
            tone="outline"
            onClick={state.markAll}
            disabled={!state.unread || state.busy}
          >
            {t('shell.markAll')}
          </Button>
        </div>
      ) : (
        <div className="row justify-between">
          <Switch
            label={t('shell.showUnread')}
            checked={onlyUnread}
            onChange={(event) => setOnlyUnread(event.target.checked)}
          />
          <Button
            tone="outline"
            onClick={state.markAll}
            disabled={!state.unread || state.busy}
          >
            {t('shell.markAll')}
          </Button>
        </div>
      )}
      <small role="status">
        {t('shell.unreadCount', { count: state.unread })}
      </small>
      {state.error && <Alert tone="error">{t(state.error)}</Alert>}
      {visible.length ? (
        <ul className="shell-notices">
          {visible.map((item) => {
            const isRead = item.read
            return (
              <li key={item.id}>
                <div>
                  <Link
                    to={noticeDestination(item.resource)}
                    onClick={(event) => {
                      if (
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return
                      event.preventDefault()
                      void state.mark(item.id).then((ok) => {
                        if (ok) {
                          onFollow?.()
                          navigate(noticeDestination(item.resource))
                        }
                      })
                    }}
                  >
                    {t('shell.' + item.label)}
                  </Link>
                  <small>
                    {t(isRead ? 'shell.read' : 'shell.unread')} ·{' '}
                    {t(
                      'admin.notifications.categories.' +
                        categorize(item.label, item.resource.kind),
                    )}{' '}
                    · {formatIstDateTime(item.createdAt, i18n.language)}
                  </small>
                </div>
                {!isRead && (
                  <Button
                    tone="outline"
                    disabled={state.busy}
                    onClick={() => void state.mark(item.id)}
                  >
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
        description={t('admin.notifications.pageDescription')}
      />
      <Card className="shell-panel">
        <NoticeList state={state} expanded />
      </Card>
    </>
  )
}
