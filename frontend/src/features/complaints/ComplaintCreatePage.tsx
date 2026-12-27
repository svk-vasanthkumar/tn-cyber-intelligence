import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../services'
import type { ComplaintInput } from '../../services/contracts/service'
import { useAuth } from '../../store/auth'
import { PageHeader } from '../../components/ui/Navigation'
import { Alert } from '../../components/ui/Display'
import { ComplaintForm } from './components/ComplaintForm'
import '../../styles/complaints.css'

export function ComplaintCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const officer = useAuth((state) => state.officer)

  if (!officer) return null

  async function handleCreate(input: ComplaintInput) {
    if (!officer) return
    const created = await services.complaints.create(input, {
      officerId: officer.id,
    })
    navigate(`/complaints/${encodeURIComponent(created.id)}`, {
      state: { toast: t('complaints.form.createdToast') },
      replace: true,
    })
  }

  return (
    <div className="cmp-root">
      <PageHeader
        title={t('shell.newComplaint')}
        description={t('complaints.form.createSubtitle')}
      />
      <Alert tone="info">{t('complaints.prototypeBanner')}</Alert>
      <ComplaintForm
        mode="create"
        onSubmit={handleCreate}
        onCancel={() => navigate('/complaints')}
      />
    </div>
  )
}
