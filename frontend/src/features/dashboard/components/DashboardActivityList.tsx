import { useTranslation } from 'react-i18next'
import type { AuditEvent } from '../../../types/domain/models'
import { EmptyState } from '../../../components/ui/Display'
import { formatIstDateTime, statusLabel, statusTone } from '../utils/format'

export function DashboardActivityList({
  events,
  showActor = false,
  emptyTitle,
}: {
  events: AuditEvent[]
  showActor?: boolean
  emptyTitle?: string
}) {
  const { t, i18n } = useTranslation()

  if (!events.length) {
    return (
      <div className="dash-empty-inline">
        <EmptyState title={emptyTitle ?? t('dashboard.noRecords')} />
      </div>
    )
  }

  return (
    <ul className="dash-activity-list">
      {events.map((event) => (
        <li key={event.id} className="dash-activity-item">
          <div className="dash-activity-main">
            <span className="dash-activity-title">
              {t('mock.activity.' + event.resourceType, {
                defaultValue: t('mock.activity.other'),
              })}{' '}
              · <span className="dash-mono">{event.action}</span>
            </span>
            <span className="dash-activity-sub">
              {event.resourceId && (
                <>
                  <bdi className="dash-mono">{event.resourceId}</bdi>
                  {showActor && ' · '}
                </>
              )}
              {showActor && event.actorRole && (
                <span>
                  {t('auth.roles.' + event.actorRole)}
                  {event.actorId ? ` (${event.actorId})` : ''}
                </span>
              )}
            </span>
          </div>
          <div className="dash-activity-meta">
            <span
              className="dash-badge"
              style={{ ['--tone' as string]: statusTone(event.outcome) }}
            >
              {statusLabel(event.outcome, t)}
            </span>
            <small>{formatIstDateTime(event.createdAt, i18n.language)}</small>
          </div>
        </li>
      ))}
    </ul>
  )
}
