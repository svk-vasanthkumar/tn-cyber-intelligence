import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiInvestigations } from '../../../services'
import { isReportEligibleStatus } from '../../../services/http/mappers/reports'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedReportGeneratePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [selectedId, setSelectedId] = useState('')

  const { data, loading, errorKey } = useApiQuery(
    'api-reports-generate-options',
    (signal) =>
      apiInvestigations.list({
        order: 'desc',
        skip: 0,
        limit: 100,
        signal,
      }),
  )

  const eligible = useMemo(
    () => (data?.items ?? []).filter((inv) => isReportEligibleStatus(inv.status)),
    [data],
  )

  const activeId = selectedId || (eligible[0]?.id ?? '')

  return (
    <div className="stack">
      <PageHeader
        title={t('apiReports.generateTitle')}
        description={t('apiReports.generateDescription')}
      >
        <Link className="btn outline" to="/reports">
          {t('apiReports.backToList')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('apiReports.noPostGenerateNotice')}</Alert>

      <Card className="shell-panel stack">
        {loading && <LoadingSpinner />}
        {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {!loading && !errorKey && eligible.length === 0 && (
          <Alert tone="info">{t('apiReports.noEligibleInvestigations')}</Alert>
        )}

        {!loading && !errorKey && eligible.length > 0 && (
          <>
            <div className="field">
              <label htmlFor="api-report-select">
                {t('apiInvestigations.selectInvestigation')}
              </label>
              <select
                id="api-report-select"
                value={activeId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {eligible.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.id.slice(0, 12)}… — #{inv.complaintId} ({inv.status} / {inv.reviewStatus})
                  </option>
                ))}
              </select>
            </div>
            <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button
                tone="primary"
                disabled={!activeId}
                onClick={() => navigate(`/reports/${encodeURIComponent(activeId)}`)}
              >
                <FileText size={16} aria-hidden="true" />
                {t('apiReports.retrieveReportAction')}
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
