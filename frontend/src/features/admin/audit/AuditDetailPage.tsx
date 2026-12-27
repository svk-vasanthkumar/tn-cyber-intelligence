import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExternalLink } from 'lucide-react'
import { services } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import { useAuth } from '../../../store/auth'
import { useMockQuery } from '../../../hooks/useMockQuery'
import { Alert, Card, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { formatIstDateTime, statusLabel, statusTone } from '../../dashboard/utils/format'
import '../../../styles/audit.css'

export function AuditDetailPage() {
  const { eventId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)

  const load = useCallback(async () => {
    if (!officer) throw new ServiceError('unauthorised')
    return services.audit.detail(eventId, { officerId: officer.id })
  }, [eventId, officer])

  const { data: detail, error } = useMockQuery(load)

  if (error) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.audit.detailTitle')} />
        <Card className="shell-panel">
          <ErrorState title={t('admin.audit.notFound')}>
            <p>{t('admin.audit.notFoundBody')}</p>
            <Link className="btn primary" to="/admin/audit">
              {t('admin.audit.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.audit.detailTitle')} />
        <Card className="shell-panel">
          <Skeleton />
        </Card>
      </div>
    )
  }

  const { event } = detail

  return (
    <div className="stack">
      <PageHeader
        title={t('admin.audit.detailTitle')}
        description={event.id}
      >
        <Link className="btn outline" to="/admin/audit">
          {t('admin.audit.backToList')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('admin.audit.appendOnlyNote')}</Alert>

      <Card className="shell-panel stack">
        <h2>{t('admin.audit.eventMetadata')}</h2>
        <dl className="aud-detail-kv">
          <div>
            <dt>{t('admin.audit.eventId')}</dt>
            <dd className="aud-mono">{event.id}</dd>
          </div>
          <div>
            <dt>{t('admin.audit.timestamp')}</dt>
            <dd>{formatIstDateTime(event.createdAt, i18n.language)}</dd>
          </div>
          <div>
            <dt>{t('admin.audit.isoTimestamp')}</dt>
            <dd className="aud-mono">{event.createdAt}</dd>
          </div>
          <div>
            <dt>{t('admin.audit.outcome')}</dt>
            <dd>
              <span
                className="adm-badge"
                style={{ ['--tone' as string]: statusTone(event.outcome) }}
              >
                {statusLabel(event.outcome, t)}
              </span>
            </dd>
          </div>
          <div>
            <dt>{t('admin.audit.actor')}</dt>
            <dd>
              {event.actorId ? (
                <>
                  {detail.actorName ?? event.actorId} (
                  <span className="aud-mono">{event.actorId}</span>)
                </>
              ) : (
                t('admin.audit.anonymous')
              )}
            </dd>
          </div>
          <div>
            <dt>{t('admin.audit.actorRoleAtEvent')}</dt>
            <dd>
              {event.actorRole ? t('auth.roles.' + event.actorRole) : '—'}
            </dd>
          </div>
          <div>
            <dt>{t('admin.audit.action')}</dt>
            <dd className="aud-mono">{event.action}</dd>
          </div>
          <div>
            <dt>{t('admin.audit.resourceType')}</dt>
            <dd>{event.resourceType}</dd>
          </div>
          <div>
            <dt>{t('admin.audit.resourceId')}</dt>
            <dd className="aud-mono">{event.resourceId ?? '—'}</dd>
          </div>
        </dl>

        <div>
          <h3>{t('admin.audit.summary')}</h3>
          <p>{event.description}</p>
        </div>

        <div>
          <h3>{t('admin.audit.linkedResource')}</h3>
          {detail.resourceExists && detail.resourceRoute ? (
            <Link className="btn outline" to={detail.resourceRoute}>
              <ExternalLink size={16} aria-hidden="true" />
              {detail.resourceLabel ?? event.resourceId}
            </Link>
          ) : (
            <Alert tone="info">{t('admin.audit.resourceUnavailable')}</Alert>
          )}
        </div>
      </Card>
    </div>
  )
}
