import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiCorrelation, apiIndicators } from '../../../services'
import {
  decodeApiIndicatorKey,
  defangApiIndicator,
} from '../../../services/http/mappers/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedIndicatorDetailPage() {
  const { t, i18n } = useTranslation()
  const { indicatorId: rawKey } = useParams<{ indicatorId: string }>()
  const decoded = useMemo(
    () => (rawKey ? decodeApiIndicatorKey(rawKey) : null),
    [rawKey],
  )
  const [copied, setCopied] = useState(false)

  const { data, loading, errorKey } = useApiQuery(
    `indicator-detail:${rawKey ?? ''}`,
    (signal) =>
      Promise.all([
        apiIndicators.list({
          indicatorType: decoded!.indicatorType,
          limit: 100,
          signal,
        }),
        apiCorrelation.sharedIndicators({
          minComplaints: 2,
          indicatorType: decoded!.indicatorType,
          signal,
        }),
      ]).then(([indPage, corr]) => {
        const target = decoded!.normalizedValue
        return {
          occurrences: indPage.items.filter(
            (row) => (row.normalizedValue ?? row.value) === target,
          ),
          truncated: indPage.total > indPage.items.length,
          sharedMatch:
            corr.items.find((item) => item.normalizedValue === target) ?? null,
        }
      }),
    Boolean(decoded),
  )

  const visibleError = decoded ? errorKey : 'apiData.errors.notFound'
  const displayValue = decoded ? defangApiIndicator(decoded.normalizedValue) : ''
  const occurrences = data?.occurrences ?? []
  const sharedMatch = data?.sharedMatch ?? null
  const truncated = data?.truncated ?? false

  const handleCopy = async () => {
    if (!displayValue) return
    try {
      await navigator.clipboard.writeText(displayValue)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('intelligence.indicators.detailTitle')}
        description={t('apiData.indicators.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/intelligence/indicators">
            {t('apiData.indicators.backToList')}
          </Link>
          {decoded && (
            <Button tone="outline" onClick={() => void handleCopy()}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? t('apiData.indicators.copied') : t('apiData.indicators.copyDefanged')}
            </Button>
          )}
        </div>
      </PageHeader>

      <Alert tone="warning">{t('apiData.indicators.preliminaryLeadNotice')}</Alert>
      {loading && <LoadingSpinner />}
      {!loading && visibleError && <Alert tone="error">{t(visibleError)}</Alert>}

      {!loading && !visibleError && decoded && (
        <>
          <Card className="shell-panel stack">
            <dl className="conn-kv">
              <div>
                <dt>{t('apiData.indicators.colType')}</dt>
                <dd>
                  <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                    {decoded.indicatorType}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colDefanged')}</dt>
                <dd className="conn-mono">{displayValue}</dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colDistinctComplaints')}</dt>
                <dd>
                  {sharedMatch
                    ? sharedMatch.complaintCount
                    : new Set(occurrences.map((o) => o.complaintId)).size}
                </dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colOccurrencesLoaded')}</dt>
                <dd>{occurrences.length}</dd>
              </div>
            </dl>
            {truncated && (
              <Alert tone="info">{t('apiData.indicators.detailTruncatedNotice')}</Alert>
            )}
          </Card>

          {sharedMatch && (
            <Card className="shell-panel stack">
              <h2>{t('apiData.correlation.sharedComplaintsHeading')}</h2>
              <p>
                {t('apiData.correlation.methodNote', {
                  method: sharedMatch.correlationMethod,
                  status: sharedMatch.reviewStatus,
                })}
              </p>
              <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                {sharedMatch.complaints.map((c) => (
                  <Link
                    key={c.complaintId}
                    className="btn outline"
                    to={`/complaints/${c.complaintId}`}
                  >
                    {c.complaintRef} (#{c.complaintId})
                  </Link>
                ))}
              </div>
            </Card>
          )}

          <Card className="shell-panel stack">
            <h2>{t('apiData.indicators.occurrencesHeading')}</h2>
            {occurrences.length === 0 ? (
              <Alert tone="info">{t('apiData.indicators.emptyState')}</Alert>
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label={t('apiData.indicators.occurrencesHeading')}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiData.complaints.colId')}</th>
                      <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                      <th scope="col">{t('apiData.indicators.colRawDefanged')}</th>
                      <th scope="col">{t('apiData.indicators.colMethod')}</th>
                      <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {occurrences.map((occ) => (
                      <tr key={occ.id}>
                        <td>{occ.id}</td>
                        <td>
                          <Link to={`/complaints/${occ.complaintId}`}>
                            #{occ.complaintId}
                          </Link>
                        </td>
                        <td className="conn-mono">{defangApiIndicator(occ.value)}</td>
                        <td>{occ.extractionMethod}</td>
                        <td>{formatIstDateTime(occ.createdAt, i18n.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
