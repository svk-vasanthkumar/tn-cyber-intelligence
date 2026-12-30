import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FilePlus2, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiInvestigations } from '../../../services'
import { isReportEligibleStatus } from '../../../services/http/mappers/reports'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const REPORT_TABS = [
  { to: '/reports', labelKey: 'shell.reports', exact: true },
  { to: '/notices', labelKey: 'v3.nav.notices' },
]

const PAGE_SIZE = 25

function classTone(reviewStatus: string): string {
  if (reviewStatus === 'approved' || reviewStatus === 'returned') {
    return 'var(--success)'
  }
  return 'var(--warning)'
}

export function ConnectedReportListPage() {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(0)
  const skip = page * PAGE_SIZE

  const { data, loading, errorKey, reload } = useApiQuery(
    `api-reports-list:${skip}:${PAGE_SIZE}`,
    (signal) =>
      apiInvestigations.list({
        order: 'desc',
        skip,
        limit: PAGE_SIZE,
        signal,
      }),
  )

  const total = data?.total ?? 0
  const hasPrev = page > 0
  const hasNext = skip + PAGE_SIZE < total

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.reports')}
        description={t('apiReports.listDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/reports/generate">
            <FilePlus2 size={16} aria-hidden="true" />
            {t('apiReports.openGenerate')}
          </Link>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiReports.dynamicGenerationNotice')}</Alert>
      <SectionTabs items={REPORT_TABS} />

      <Card className="shell-panel stack">
        {loading && <LoadingSpinner />}
        {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {!loading && !errorKey && data && data.items.length === 0 && (
          <Alert tone="info">{t('apiReports.emptyList')}</Alert>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && (
          <>
            <div
              className="table-wrap"
              role="region"
              aria-label={t('shell.reports')}
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colUid')}</th>
                    <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                    <th scope="col">{t('apiInvestigations.colStatus')}</th>
                    <th scope="col">{t('apiReports.colClassification')}</th>
                    <th scope="col">{t('apiInvestigations.colUpdated')}</th>
                    <th scope="col">{t('apiReviews.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((inv) => {
                    const eligible = isReportEligibleStatus(inv.status)
                    const label =
                      inv.reviewStatus === 'approved' ||
                      inv.reviewStatus === 'returned'
                        ? 'officer-reviewed'
                        : 'preliminary'
                    return (
                      <tr key={inv.id}>
                        <td className="conn-mono">
                          {eligible ? (
                            <Link to={`/reports/${encodeURIComponent(inv.id)}`}>
                              {inv.id.slice(0, 12)}…
                            </Link>
                          ) : (
                            <span>{inv.id.slice(0, 12)}…</span>
                          )}
                        </td>
                        <td>
                          <Link to={`/complaints/${inv.complaintId}`}>
                            #{inv.complaintId}
                          </Link>
                        </td>
                        <td>{t('apiInvestigations.statuses.' + inv.status)}</td>
                        <td>
                          {eligible ? (
                            <span
                              className="conn-badge"
                              style={{ ['--tone' as string]: classTone(inv.reviewStatus) }}
                            >
                              {t('apiReports.classifications.' + label)}
                            </span>
                          ) : (
                            t('apiReports.notAvailableYet')
                          )}
                        </td>
                        <td>{formatIstDateTime(inv.updatedAt, i18n.language)}</td>
                        <td>
                          {eligible ? (
                            <Link
                              className="btn outline"
                              to={`/reports/${encodeURIComponent(inv.id)}`}
                            >
                              {t('apiReports.openReport')}
                            </Link>
                          ) : (
                            <Link
                              className="btn outline"
                              to={`/investigations/${encodeURIComponent(inv.id)}`}
                            >
                              {t('apiReviews.openInvestigation')}
                            </Link>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button
                tone="outline"
                disabled={!hasPrev}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                {t('apiReviews.previousPage')}
              </Button>
              <small>
                {t('apiReviews.pageRange', {
                  from: skip + 1,
                  to: Math.min(skip + data.items.length, total),
                  total,
                })}
              </small>
              <Button
                tone="outline"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('apiReviews.nextPage')}
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
