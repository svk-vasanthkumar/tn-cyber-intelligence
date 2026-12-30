import { useState } from 'react'
import { Link } from 'react-router-dom'
import { History, RefreshCw } from 'lucide-react'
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

const REVIEW_TABS = [
  { to: '/reviews', labelKey: 'dashSimple.actions.pendingReviews', exact: true },
  { to: '/reviews/history', labelKey: 'dashSimple.actions.reviewHistory' },
  { to: '/reviews/classifications', labelKey: 'v3.nav.classifications' },
]

const PAGE_SIZE = 25

function reviewTone(status: string): string {
  switch (status) {
    case 'approved':
      return 'var(--success)'
    case 'returned':
    case 'pending':
      return 'var(--warning)'
    default:
      return 'var(--muted)'
  }
}

export function ConnectedReviewQueuePage() {
  const { t, i18n } = useTranslation()
  const [showAll, setShowAll] = useState(false)
  const [page, setPage] = useState(0)
  const skip = page * PAGE_SIZE

  const { data, loading, errorKey, reload } = useApiQuery(
    `api-reviews-queue:${showAll ? 'all' : 'pending'}:${skip}:${PAGE_SIZE}`,
    (signal) =>
      apiInvestigations.list({
        reviewQueue: !showAll,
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
        title={t('apiReviews.queueTitle')}
        description={t('apiReviews.queueDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/reviews/history">
            <History size={16} aria-hidden="true" />
            {t('apiReviews.openHistory')}
          </Link>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiReviews.queueContractNotice')}</Alert>
      <SectionTabs items={REVIEW_TABS} />

      <Card className="shell-panel stack">
        <div className="row justify-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button
              tone={!showAll ? 'primary' : 'outline'}
              onClick={() => {
                setShowAll(false)
                setPage(0)
              }}
            >
              {t('apiReviews.filterAwaiting')}
            </Button>
            <Button
              tone={showAll ? 'primary' : 'outline'}
              onClick={() => {
                setShowAll(true)
                setPage(0)
              }}
            >
              {t('apiReviews.filterAll')}
            </Button>
          </div>
          {data && (
            <p>
              <small>{t('apiReviews.totalRecords', { count: data.total })}</small>
            </p>
          )}
        </div>

        {loading && <LoadingSpinner />}
        {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {!loading && !errorKey && data && data.items.length === 0 && (
          <Alert tone="info">
            {showAll ? t('apiReviews.emptyAll') : t('apiReviews.emptyQueue')}
          </Alert>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && (
          <>
            <div
              className="table-wrap"
              role="region"
              aria-label={t('apiReviews.queueTitle')}
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colUid')}</th>
                    <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                    <th scope="col">{t('apiInvestigations.colStatus')}</th>
                    <th scope="col">{t('apiInvestigations.colReviewStatus')}</th>
                    <th scope="col">{t('apiInvestigations.colUpdated')}</th>
                    <th scope="col">{t('apiReviews.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((inv) => (
                    <tr key={inv.id}>
                      <td className="conn-mono">
                        <Link to={`/reviews/${encodeURIComponent(inv.id)}`}>
                          {inv.id.slice(0, 12)}…
                        </Link>
                      </td>
                      <td>
                        <Link to={`/complaints/${inv.complaintId}`}>
                          #{inv.complaintId}
                        </Link>
                      </td>
                      <td>{t('apiInvestigations.statuses.' + inv.status)}</td>
                      <td>
                        <span
                          className="conn-badge"
                          style={{ ['--tone' as string]: reviewTone(inv.reviewStatus) }}
                        >
                          {inv.reviewStatus}
                        </span>
                      </td>
                      <td>{formatIstDateTime(inv.updatedAt, i18n.language)}</td>
                      <td>
                        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                          <Link
                            className="btn outline"
                            to={`/reviews/${encodeURIComponent(inv.id)}`}
                          >
                            {t('apiReviews.openReview')}
                          </Link>
                          {isReportEligibleStatus(inv.status) && (
                            <Link
                              className="btn outline"
                              to={`/reports/${encodeURIComponent(inv.id)}`}
                            >
                              {t('apiReports.openReport')}
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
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
