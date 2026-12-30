import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, RefreshCw, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiCorrelation, apiIndicators } from '../../../services'
import { BACKEND_INDICATOR_TYPES } from '../../../services/http/dto/indicators'
import {
  defangApiIndicator,
  encodeApiIndicatorKey,
  groupApiIndicatorOccurrences,
} from '../../../services/http/mappers/indicators'
import type { ApiBulkExtractionResult } from '../../../services/http/mappers/correlation'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import {
  apiErrorTranslationKey,
  canMutateApiData,
  sanitizeCsvCell,
  triggerTextDownload,
} from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INTEL_TABS = [
  { to: '/intelligence/correlation', labelKey: 'dashSimple.actions.relatedComplaints' },
  { to: '/intelligence/indicators', labelKey: 'dashSimple.actions.indicators' },
  { to: '/intelligence/graph', labelKey: 'shell.graph' },
  { to: '/intelligence/repository', labelKey: 'v3.nav.intelligenceRepository' },
]

const PAGE_SIZE = 50

export function ConnectedIndicatorListPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const officerId = officer?.id ?? ''
  const canMutate = canMutateApiData(officer?.role)

  const [viewMode, setViewMode] = useState<'occurrences' | 'grouped'>('occurrences')
  const [indicatorType, setIndicatorType] = useState('')
  const [complaintIdInput, setComplaintIdInput] = useState('')
  const [appliedComplaintId, setAppliedComplaintId] = useState<number | undefined>(undefined)
  const [filterError, setFilterError] = useState<string | null>(null)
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

  const { data, loading, errorKey, reload } = useApiQuery(
    `indicators:${pageIndex}:${indicatorType}:${appliedComplaintId ?? ''}`,
    (signal) =>
      apiIndicators.list({
        skip: pageIndex * PAGE_SIZE,
        limit: PAGE_SIZE,
        indicatorType: indicatorType || undefined,
        complaintId: appliedComplaintId,
        signal,
      }),
  )

  const grouped = useMemo(
    () => (data ? groupApiIndicatorOccurrences(data.items) : []),
    [data],
  )

  const handleApplyComplaintFilter = useCallback(() => {
    setFilterError(null)
    const trimmed = complaintIdInput.trim()
    if (!trimmed) {
      setAppliedComplaintId(undefined)
      setPageIndex(0)
      return
    }
    const parsed = Number.parseInt(trimmed, 10)
    if (Number.isInteger(parsed) && parsed > 0) {
      setAppliedComplaintId(parsed)
      setPageIndex(0)
    } else {
      setFilterError('apiData.errors.validation')
    }
  }, [complaintIdInput])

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

  const handleExportCsv = () => {
    if (!data || data.items.length === 0) return
    const header = [
      'id',
      'complaint_id',
      'indicator_type',
      'defanged_normalized_value',
      'extraction_method',
      'created_at',
    ].map(sanitizeCsvCell).join(',')
    const lines = data.items.map((row) =>
      [
        String(row.id),
        String(row.complaintId),
        row.indicatorType,
        defangApiIndicator(row.normalizedValue ?? row.value),
        row.extractionMethod,
        row.createdAt,
      ].map(sanitizeCsvCell).join(','),
    )
    triggerTextDownload(
      '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n',
      'tn-cyber-api-indicator-occurrences.csv',
      'text/csv;charset=utf-8',
    )
  }

  const visibleExtractResult =
    extractResult?.officerId === officerId ? extractResult.result : null
  const visibleExtractError =
    extractError?.officerId === officerId ? extractError.key : null
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const isPartialPage = Boolean(data && data.total > data.items.length)

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.indicators')}
        description={t('apiData.indicators.listDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {data && data.items.length > 0 && (
            <Button tone="outline" onClick={handleExportCsv}>
              <Download size={16} aria-hidden="true" />
              {t('apiData.indicators.exportCsv')}
            </Button>
          )}
          {canMutate && (
            <Button
              tone="primary"
              disabled={extracting}
              onClick={() => void handleExtractPending()}
            >
              <Sparkles size={16} aria-hidden="true" />
              {extracting
                ? t('apiData.complaints.extractingPending')
                : t('apiData.complaints.extractPendingAction')}
            </Button>
          )}
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiData.indicators.occurrenceModelNotice')}</Alert>
      <SectionTabs items={INTEL_TABS} />
      {filterError && <Alert tone="error">{t(filterError)}</Alert>}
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
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="api-ind-type">{t('apiData.indicators.colType')}</label>
            <select
              id="api-ind-type"
              value={indicatorType}
              onChange={(e) => {
                setIndicatorType(e.target.value)
                setPageIndex(0)
              }}
            >
              <option value="">{t('apiData.indicators.allTypes')}</option>
              {BACKEND_INDICATOR_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="api-ind-complaint">{t('apiData.indicators.filterComplaintId')}</label>
            <input
              id="api-ind-complaint"
              type="text"
              inputMode="numeric"
              value={complaintIdInput}
              onChange={(e) => setComplaintIdInput(e.target.value)}
              placeholder="e.g. 1"
            />
          </div>
          <Button tone="outline" onClick={handleApplyComplaintFilter}>
            {t('apiData.indicators.applyFilter')}
          </Button>
          <div className="row" style={{ gap: '0.4rem' }}>
            <Button
              tone={viewMode === 'occurrences' ? 'primary' : 'outline'}
              onClick={() => setViewMode('occurrences')}
            >
              {t('apiData.indicators.modeOccurrences')}
            </Button>
            <Button
              tone={viewMode === 'grouped' ? 'primary' : 'outline'}
              onClick={() => setViewMode('grouped')}
            >
              {t('apiData.indicators.modeGrouped')}
            </Button>
          </div>
        </div>

        {viewMode === 'grouped' && isPartialPage && (
          <Alert tone="warning">{t('apiData.indicators.groupedPartialNotice')}</Alert>
        )}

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
          <Alert tone="info">{t('apiData.indicators.emptyState')}</Alert>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && viewMode === 'occurrences' && (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('apiData.indicators.heading')}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiData.complaints.colId')}</th>
                  <th scope="col">{t('apiData.indicators.colType')}</th>
                  <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                  <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                  <th scope="col">{t('apiData.indicators.colMethod')}</th>
                  <th scope="col">{t('apiData.complaints.colCreated')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const norm = item.normalizedValue ?? item.value
                  const key = encodeApiIndicatorKey(item.indicatorType, norm)
                  return (
                    <tr key={item.id}>
                      <td>{item.id}</td>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                          {item.indicatorType}
                        </span>
                      </td>
                      <td className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                        <Link to={`/intelligence/indicators/${encodeURIComponent(key)}`}>
                          {defangApiIndicator(norm)}
                        </Link>
                      </td>
                      <td>
                        <Link to={`/complaints/${item.complaintId}`}>
                          #{item.complaintId}
                        </Link>
                      </td>
                      <td>{item.extractionMethod}</td>
                      <td>{formatIstDateTime(item.createdAt, i18n.language)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && viewMode === 'grouped' && (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('apiData.indicators.modeGrouped')}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiData.indicators.colType')}</th>
                  <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                  <th scope="col">{t('apiData.indicators.colDistinctComplaints')}</th>
                  <th scope="col">{t('apiData.indicators.colOccurrences')}</th>
                  <th scope="col">{t('apiData.indicators.colFirstSeen')}</th>
                  <th scope="col">{t('apiData.indicators.colLastSeen')}</th>
                </tr>
              </thead>
              <tbody>
                {grouped.map((g) => (
                  <tr key={g.key}>
                    <td>
                      <span
                        className="conn-badge"
                        style={{
                          ['--tone' as string]:
                            g.complaintCount >= 2 ? 'var(--warning)' : 'var(--info)',
                        }}
                      >
                        {g.indicatorType}
                      </span>
                    </td>
                    <td className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                      <Link to={`/intelligence/indicators/${encodeURIComponent(g.key)}`}>
                        {g.displayValue}
                      </Link>
                    </td>
                    <td>{g.complaintCount}</td>
                    <td>{g.occurrenceCount}</td>
                    <td>{g.firstSeenAt ? formatIstDateTime(g.firstSeenAt, i18n.language) : '—'}</td>
                    <td>{g.lastSeenAt ? formatIstDateTime(g.lastSeenAt, i18n.language) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !errorKey && data && (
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
        )}
      </Card>
    </div>
  )
}
