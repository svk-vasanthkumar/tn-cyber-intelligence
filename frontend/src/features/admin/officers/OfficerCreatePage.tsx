import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { Officer } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { Alert, Card } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { ConfirmDialog } from '../../../components/ui/Overlays'
import { OfficerForm, type OfficerFormValues } from './components/OfficerForm'
import '../../../styles/administration.css'

const emptyValues: OfficerFormValues = {
  username: '',
  name: '',
  role: 'analyst',
  active: true,
  password: '',
  confirmPassword: '',
}

export function OfficerCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const currentOfficer = useAuth((state) => state.officer)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [created, setCreated] = useState<Officer | null>(null)

  async function handleSubmit(values: OfficerFormValues) {
    if (!currentOfficer) return
    setBusy(true)
    setServerError(null)
    try {
      const officer = await services.officers.create(
        {
          username: values.username,
          name: values.name,
          role: values.role,
          active: values.active,
          password: values.password,
          confirmPassword: values.confirmPassword,
        },
        { officerId: currentOfficer.id },
      )
      setDirty(false)
      setCreated(officer)
    } catch (cause) {
      if (cause instanceof ServiceError) {
        if (cause.fields?.username === 'duplicate') {
          setServerError(t('admin.officers.errors.duplicateUsername'))
        } else if (cause.fields?.password === 'length') {
          setServerError(
            t('admin.officers.validation.passwordMin', { min: 14 }),
          )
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

  return (
    <div className="stack">
      <PageHeader
        title={t('admin.officers.createTitle')}
        description={t('admin.officers.createDescription')}
      >
        <Link className="btn outline" to="/admin/officers">
          {t('admin.officers.backToList')}
        </Link>
      </PageHeader>

      <Alert tone="warning">{t('admin.officers.createSecurityNote')}</Alert>

      {created ? (
        <Card className="shell-panel stack">
          <Alert tone="success">
            {t('admin.officers.createdSuccess', {
              name: created.name,
              username: created.username,
            })}
          </Alert>
          <dl className="adm-kv">
            <div>
              <dt>{t('admin.officers.officerId')}</dt>
              <dd className="adm-mono">{created.id}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.role')}</dt>
              <dd>{t('auth.roles.' + created.role)}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.status')}</dt>
              <dd>
                {t(
                  created.active
                    ? 'admin.officers.active'
                    : 'admin.officers.inactive',
                )}
              </dd>
            </div>
          </dl>
          <div className="adm-actions">
            <Link
              className="btn primary"
              to={`/admin/officers/${encodeURIComponent(created.id)}`}
            >
              {t('admin.officers.viewOfficer')}
            </Link>
            <Link className="btn outline" to="/admin/officers">
              {t('admin.officers.backToList')}
            </Link>
          </div>
        </Card>
      ) : (
        <Card className="shell-panel">
          <OfficerForm
            mode="create"
            initialValues={emptyValues}
            busy={busy}
            serverError={serverError}
            onDirtyChange={setDirty}
            onSubmit={(values) => void handleSubmit(values)}
            onCancel={() => {
              if (dirty) setDiscardOpen(true)
              else navigate('/admin/officers')
            }}
          />
        </Card>
      )}

      <ConfirmDialog
        open={discardOpen}
        title={t('admin.officers.discardTitle')}
        confirmLabel={t('admin.officers.discardConfirm')}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => navigate('/admin/officers')}
      >
        <p>{t('admin.officers.discardBody')}</p>
      </ConfirmDialog>
    </div>
  )
}
