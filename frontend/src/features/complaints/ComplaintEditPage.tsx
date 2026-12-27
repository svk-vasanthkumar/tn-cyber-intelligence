import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../services'
import { ServiceError, type ComplaintInput } from '../../services/contracts/service'
import type { ComplaintDetail } from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { PageHeader } from '../../components/ui/Navigation'
import { Alert, Card, ErrorState, Skeleton } from '../../components/ui/Display'
import { ComplaintForm } from './components/ComplaintForm'
import '../../styles/complaints.css'

export function ComplaintEditPage() {
  const { complaintId = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const officer = useAuth((state) => state.officer)
  const navState = location.state as { listQuery?: string } | null

  const [detail, setDetail] = useState<ComplaintDetail | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.complaints.detail(complaintId).then(
      (data) => {
        if (cancelled) return
        setDetail(data)
        setError(null)
        setLoading(false)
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
  }, [complaintId])

  if (!officer) return null

  if (loading) {
    return (
      <div className="cmp-root">
        <PageHeader title={t('complaints.form.editTitle')} />
        <Card className="cmp-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !detail) {
    return (
      <div className="cmp-root">
        <PageHeader title={t('complaints.detail.notFoundTitle')} />
        <Card className="cmp-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>
              {error?.status === 404
                ? t('complaints.detail.notFoundBody')
                : error
                  ? t(error.translationKey)
                  : t('mock.errors.not_found')}
            </p>
            <Link className="btn primary" to="/complaints">
              {t('complaints.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const backTarget = `/complaints/${encodeURIComponent(detail.complaint.id)}`

  async function handleSave(input: ComplaintInput) {
    if (!officer || !detail) return
    await services.complaints.update(detail.complaint.id, input, {
      officerId: officer.id,
    })
    navigate(backTarget, {
      state: {
        listQuery: navState?.listQuery,
        toast: t('complaints.form.updatedToast'),
      },
      replace: true,
    })
  }

  return (
    <div className="cmp-root">
      <PageHeader
        title={`${t('complaints.form.editTitle')} · ${detail.complaint.reference}`}
        description={t('complaints.form.editSubtitle')}
      />
      <Alert tone="info">{t('complaints.prototypeBanner')}</Alert>
      <ComplaintForm
        mode="edit"
        initial={{
          reference: detail.complaint.reference,
          source: detail.complaint.source,
          district: detail.complaint.district,
          category: detail.complaint.category,
          language: detail.complaint.language,
          description: detail.complaint.description,
        }}
        narrativeLocked={detail.narrativeLocked}
        editBlockedReason={detail.editBlockedReason}
        onSubmit={handleSave}
        onCancel={() =>
          navigate(backTarget, { state: { listQuery: navState?.listQuery } })
        }
      />
    </div>
  )
}
