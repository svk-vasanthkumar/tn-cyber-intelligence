import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, RefreshCw, Sparkles, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiComplaints, apiCorrelation } from '../../../services'
import type { ApiBulkExtractionResult } from '../../../services/http/mappers/correlation'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner, SearchInput } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { apiErrorTranslationKey, canMutateApiData } from './apiErrorText'
import '../../../styles/connection.css'

const PAGE_SIZE = 25

function formatSourceLabel(raw: string): string {
  const map: Record<string, string> = {
    manual: 'Manual Entry',
    ncrp_portal: 'NCRP Portal',
    ncrp_upload: 'NCRP Import',
    bulk_upload: 'Bulk Import',
    helpline_1930: 'Helpline 1930',
    station_referral: 'Police Station',
    cyber_cell_email: 'Cyber Cell Email',
    social_monitoring: 'Social Monitoring',
  }
  return map[raw] ?? raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function ConnectedComplaintListPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const canMutate = canMutateApiData(officer?.role)

  const [searchInput, setSearchInput] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [extracting, setExtracting] = useState(false)
  const [extractResult, setExtractResult] = useState<{
    officerId: string
    result: ApiBulkExtractionResult
  } | null>(null)
  const [extractError, setExtractError] = useState<{
    officerId: string
    key: string
  } | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedQuery(searchInput.trim())
      setPageIndex(0)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const { data, loading, errorKey, reload } = useApiQuery(
    `complaints:${pageIndex}:${PAGE_SIZE}:${appliedQuery}`,
    (signal) =>
      apiComplaints.list({
        skip: pageIndex * PAGE_SIZE,
        limit: PAGE_SIZE,
        q: appliedQuery || undefined,
        signal,
      }),
  )

  const handleExtractPending = useCallback(async () => {
    if (extracting || !canMutate) return
    const startOfficer = useAuth.getState().officer?.id ?? ''
    setExtracting(true)
    setExtractError(null)
    setExtractResult(null)
    try {
      const res = await apiCorrelation.extractPending(100)
      if ((useAuth.getState().officer?.id ?? '') !== startOfficer) return
      setExtractResult({ officerId: startOfficer, result: res })
      reload()
    } catch (err) {
      if ((useAuth.getState().officer?.id ?? '') !== startOfficer) return
      setExtractError({ officerId: startOfficer, key: apiErrorTranslationKey(err) })
    } finally {
      if ((useAuth.getState().officer?.id ?? '') === startOfficer) setExtracting(false)
    }
  }, [extracting, canMutate, reload])

  const officerId = officer?.id ?? ''
  const visibleExtractResult =
    extractResult?.officerId === officerId ? extractResult.result : null
  const visibleExtractError =
    extractError?.officerId === officerId ? extractError.key : null
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.complaints')}
        description={t('cmpSimple.listSubtitle')}
      >
        <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {canMutate && (
            <>
              <Button
                tone="outline"
                disabled={extracting}
                onClick={() => void handleExtractPending()}
              >
                <Sparkles size={16} aria-hidden="true" />
                {extracting
                  ? t('apiData.complaints.extractingPending')
                  : t('cmpSimple.extractPending')}
              </Button>
              <Link className="btn outline" to="/complaints/import">
                <Upload size={16} aria-hidden="true" />
                {t('shell.bulkImport')}
              </Link>
              <Link className="btn primary" to="/complaints/new">
                <Plus size={16} aria-hidden="true" />
                {t('shell.newComplaint')}
              </Link>
            </>
          )}
        </div>
      </PageHeader>

      {visibleExtractError && <Alert tone="error">{t(visibleExtractError)}</Alert>}
      {visibleExtractResult && (
        <Alert tone="success">
          {t('apiData.complaints.extractPendingSummary', {
            processed: visibleExtractResult.processedComplaints,
            detected: visibleExtractResult.totalDetected,
            saved: visibleExtractResult.newlySaved,
            duplicates: visibleExtractResult.duplicates,
            remaining: visibleExtractResult.remainingPending,
          })}
        </Alert>
      )}

      <Card className="shell-panel stack">
        <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ flex: '1 1 18rem', maxWidth: '28rem' }}>
            <SearchInput
              label={t('cmpSimple.searchPlaceholder')}
              value={searchInput}
              onValue={setSearchInput}
            />
          </div>
          {data && (
            <small>{t('apiData.complaints.serverTotal', { total: data.total })}</small>
          )}
        </div>

        {loading && <LoadingSpinner />}

        {!loading && errorKey && (
          <div className="stack">
            <Alert tone="error">{t(errorKey)}</Alert>
            <div>
              <Button tone="outline" onClick={reload}>
                {t('retry')}
              </Button>
            </div>
          </div>
        )}

        {!loading && !errorKey && data && data.items.length === 0 && (
          <Alert tone="info">
            {appliedQuery ? t('cmpSimple.noSearchMatches') : t('apiData.complaints.emptyState')}
          </Alert>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && (
          <>
            <div
              className="table-wrap"
              role="region"
              aria-label={t('apiData.complaints.tableHeading')}
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.complaints.colRef')}</th>
                    <th scope="col">{t('apiData.complaints.colCategory')}</th>
                    <th scope="col">{t('apiData.complaints.colSource')}</th>
                    <th scope="col">{t('apiData.complaints.colStatus')}</th>
                    <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    <th scope="col">{t('apiData.complaints.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link to={`/complaints/${item.id}`} className="conn-mono" style={{ fontWeight: 600 }}>
                          {item.complaintRef}
                        </Link>
                      </td>
                      <td>{item.category ?? '—'}</td>
                      <td>{formatSourceLabel(item.source)}</td>
                      <td>
                        <span
                          className="conn-badge"
                          style={{
                            ['--tone' as string]:
                              item.status === 'extracted'
                                ? 'var(--success)'
                                : 'var(--warning)',
                          }}
                        >
                          {t('apiData.statuses.' + item.status)}
                        </span>
                      </td>
                      <td>{formatIstDateTime(item.createdAt, i18n.language)}</td>
                      <td>
                        <Link className="btn outline" to={`/complaints/${item.id}`}>
                          {t('apiData.complaints.viewDetails')}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <small>
                {t('apiData.pagination', {
                  page: pageIndex + 1,
                  totalPages,
                  total: data.total,
                })}
              </small>
              <div className="row" style={{ gap: '0.5rem' }}>
                <Button
                  tone="outline"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                >
                  {t('previous')}
                </Button>
                <Button
                  tone="outline"
                  disabled={pageIndex + 1 >= totalPages}
                  onClick={() => setPageIndex((p) => p + 1)}
                >
                  {t('next')}
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
