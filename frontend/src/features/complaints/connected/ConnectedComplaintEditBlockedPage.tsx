import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Alert, Card } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'

export function ConnectedComplaintEditBlockedPage() {
  const { t } = useTranslation()
  const { complaintId } = useParams<{ complaintId: string }>()
  return (
    <div className="stack">
      <PageHeader title={t('complaints.editComplaint')} />
      <Card className="shell-panel stack">
        <Alert tone="warning">{t('apiData.complaints.editUnsupportedNotice')}</Alert>
        <p>{t('apiData.complaints.editUnsupportedDetail')}</p>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          {complaintId && (
            <Link className="btn primary" to={`/complaints/${complaintId}`}>
              {t('apiData.complaints.viewDetails')}
            </Link>
          )}
          <Link className="btn outline" to="/complaints">
            {t('apiData.complaints.backToList')}
          </Link>
        </div>
      </Card>
    </div>
  )
}
