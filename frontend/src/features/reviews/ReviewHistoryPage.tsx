import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import type { OfficerReview } from '../../types/domain/models'
import { Card, EmptyState } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { formatIstDateTime, statusTone } from '../dashboard/utils/format'
import '../../styles/reviews.css'

type HistoryRow = {
  review: OfficerReview
  sourceReference: string
  ownerName: string
  reviewerName: string
}

export function ReviewHistoryPage() {
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [rows, setRows] = useState<HistoryRow[]>([])

  useEffect(() => {
    let cancelled = false
    void services.reviews.history().then((data) => {
      if (!cancelled) setRows(data)
    })
    return () => {
      cancelled = true
    }
  }, [revision])

  return (
    <div className="rev-root">
      <div className="rev-header">
        <PageHeader
          title={t('reviewFlow.historyTitle')}
          description={t('reviewFlow.queueSubtitle')}
        />
        <Link className="btn outline" to="/reviews">
          <ArrowLeft aria-hidden="true" />
          {t('reviewFlow.backToQueue')}
        </Link>
      </div>

      <Card className="rev-panel">
        {rows.length === 0 ? (
          <EmptyState title={t('noResults')} />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('reviewFlow.historyTitle')}
            tabIndex={0}
          >
            <table className="rev-table">
              <thead>
                <tr>
                  <th scope="col">Investigation</th>
                  <th scope="col">Source</th>
                  <th scope="col">Reviewer</th>
                  <th scope="col">Decision</th>
                  <th scope="col">Remarks</th>
                  <th scope="col">Time (IST)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ review, sourceReference, reviewerName }) => (
                  <tr key={review.id}>
                    <td className="rev-mono">
                      <Link
                        to={`/reviews/${encodeURIComponent(review.investigationId)}`}
                      >
                        {review.investigationId}
                      </Link>
                    </td>
                    <td className="rev-mono">{sourceReference}</td>
                    <td>{reviewerName}</td>
                    <td>
                      <span
                        className="rev-badge"
                        style={{ ['--tone' as string]: statusTone(review.decision) }}
                      >
                        {t('reviewFlow.states.' + review.decision)}
                      </span>
                    </td>
                    <td>{review.comment}</td>
                    <td>{formatIstDateTime(review.createdAt, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
