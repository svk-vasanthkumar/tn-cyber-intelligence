import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import { useAuth } from '../../../store/auth'
import { useMockQuery } from '../../../hooks/useMockQuery'
import { Alert, Card, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { ConfirmDialog } from '../../../components/ui/Overlays'
import { OfficerForm, type OfficerFormValues } from './components/OfficerForm'
import '../../../styles/administration.css'

export function OfficerEditPage() {
  const { officerId = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const currentOfficer = useAuth((state) => state.officer)

  const load = useCallback(async () => {
    return services.officers.get(officerId)
  }, [officerId])

  const { data: officer, error } = useMockQuery(load)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  if (error) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.officers.editTitle')} />
        <Card className="shell-panel">
          <ErrorState title={t('admin.officers.notFound')}>
            <Link className="btn primary" to="/admin/officers">
              {t('admin.officers.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  if (!officer) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.officers.editTitle')} />
        <Card className="shell-panel">
          <Skeleton />
        </Card>
      </div>
    )
  }

  const initialValues: OfficerFormValues = {
    username: officer.username,
    name: officer.name,
    role: officer.role,
    active: officer.active,
    password: '',
    confirmPassword: '',
  }

  async function handleSubmit(values: OfficerFormValues) {
    if (!currentOfficer || !officer) return
    setBusy(true)
    setServerError(null)
    try {
      await services.officers.update(
        officer.id,
        { username: values.username, name: values.name },
        { officerId: currentOfficer.id },
      )
      setDirty(false)
      navigate(`/admin/officers/${encodeURIComponent(officer.id)}`)
    } catch (cause) {
      if (cause instanceof ServiceError) {
        if (cause.fields?.username === 'duplicate') {
          setServerError(t('admin.officers.errors.duplicateUsername'))
        } else {
          setServerError(t(cause.translationKey))
        }
      } else {
        setServerError(t('mock.errors.internal'))
      }
    } finally {
      setBusy(false)
    }
  }

  const detailUrl = `/admin/officers/${encodeURIComponent(officer.id)}`

  return (
    <div className="stack">
      <PageHeader
        title={t('admin.officers.editTitle')}
        description={`${officer.name} (${officer.id})`}
      >
        <Link className="btn outline" to={detailUrl}>
          {t('admin.officers.viewOfficer')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('admin.officers.editProfileNote')}</Alert>

      <Card className="shell-panel">
        <OfficerForm
          key={`${officer.id}:${officer.updatedAt ?? ''}`}
          mode="edit"
          initialValues={initialValues}
          busy={busy}
          serverError={serverError}
          onDirtyChange={setDirty}
          onSubmit={(values) => void handleSubmit(values)}
          onCancel={() => {
            if (dirty) setDiscardOpen(true)
            else navigate(detailUrl)
          }}
        />
      </Card>

      <ConfirmDialog
        open={discardOpen}
        title={t('admin.officers.discardTitle')}
        confirmLabel={t('admin.officers.discardConfirm')}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => navigate(detailUrl)}
      >
        <p>{t('admin.officers.discardBody')}</p>
      </ConfirmDialog>
    </div>
  )
}
