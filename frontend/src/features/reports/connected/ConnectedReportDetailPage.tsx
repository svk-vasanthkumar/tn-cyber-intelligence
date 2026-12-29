import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Download, FileJson, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiReports } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import { defangApiIndicator } from '../../../services/http/mappers/indicators'
import { sanitizeReportFileName } from '../../../services/http/mappers/reports'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import {
  apiErrorTranslationKey,
  triggerTextDownload,
} from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

function renderIndicatorValue(item: unknown): string {
  if (typeof item === 'string') return defangApiIndicator(item)
  if (typeof item === 'object' && item !== null) {
    const rec = item as Record<string, unknown>
    const raw =
      typeof rec.value === 'string'
        ? rec.value
        : typeof rec.normalized_value === 'string'
          ? rec.normalized_value
          : JSON.stringify(rec)
    const kind =
      typeof rec.indicator_type === 'string'
        ? rec.indicator_type
        : typeof rec.type === 'string'
          ? rec.type
          : ''
    return kind ? `${kind}: ${defangApiIndicator(raw)}` : defangApiIndicator(raw)
  }
  return String(item ?? '')
}

function humanizeField(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function StructuredDataView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === '') {
    return <span>—</span>
  }
  if (typeof value === 'boolean') {
    return <span>{value ? 'Yes' : 'No'}</span>
  }
  if (typeof value === 'number' || typeof value === 'string') {
    return <span style={{ overflowWrap: 'anywhere' }}>{String(value)}</span>
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span>—</span>
    if (value.every((item) => item === null || typeof item !== 'object')) {
      return (
        <ul className="stack" style={{ paddingLeft: '1.25rem', margin: 0, gap: '0.25rem' }}>
          {value.map((item, idx) => (
            <li key={idx} style={{ overflowWrap: 'anywhere' }}>
              {item === null || item === undefined ? '—' : String(item)}
            </li>
          ))}
        </ul>
      )
    }
    return (
      <div className="stack" style={{ gap: '0.6rem' }}>
        {value.map((item, idx) => (
          <div
            key={idx}
            style={{
              padding: '0.6rem 0.75rem',
              border: 'var(--edge)',
              borderRadius: 'var(--radius)',
              background: 'var(--bg)',
            }}
          >
            <StructuredDataView value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    )
  }
  const entries = Object.entries(value as Record<string, unknown>)
  if (entries.length === 0) return <span>—</span>
  return (
    <dl className="conn-kv" style={{ gap: depth > 0 ? '0.5rem' : '0.75rem' }}>
      {entries.map(([key, val]) => {
        const isComplex = val !== null && typeof val === 'object'
        return (
          <div key={key} style={isComplex ? { gridColumn: '1 / -1' } : undefined}>
            <dt>{humanizeField(key)}</dt>
            <dd>
              <StructuredDataView value={val} depth={depth + 1} />
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

export function ConnectedReportDetailPage() {
  const { t, i18n } = useTranslation()
  const { reportId: uid = '' } = useParams<{ reportId: string }>()
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [downloadErrorKey, setDownloadErrorKey] = useState<string | null>(null)
  const [downloadSuccessKey, setDownloadSuccessKey] = useState<string | null>(null)

  const {
    data: report,
    loading,
    errorKey,
    reload,
  } = useApiQuery(
    `api-report-detail:${uid}`,
    (signal) => apiReports.getJson(uid, signal),
    Boolean(uid),
  )

  const handleDownloadJson = useCallback(() => {
    if (!report) return
    setDownloadErrorKey(null)
    triggerTextDownload(
      JSON.stringify(report.rawDto, null, 2),
      sanitizeReportFileName(report.id, 'json'),
      'application/json;charset=utf-8',
    )
    setDownloadSuccessKey('apiReports.jsonDownloaded')
  }, [report])

  const handleDownloadPdf = useCallback(async () => {
    if (!uid || downloadingPdf) return
    setDownloadingPdf(true)
    setDownloadErrorKey(null)
    setDownloadSuccessKey(null)
    try {
      const blob = await apiReports.downloadPdf(uid)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = sanitizeReportFileName(uid, 'pdf')
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDownloadSuccessKey('apiReports.pdfDownloaded')
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'conflict') {
        setDownloadErrorKey('apiReports.unavailableConflict')
      } else {
        setDownloadErrorKey(apiErrorTranslationKey(err))
      }
    } finally {
      setDownloadingPdf(false)
    }
  }, [uid, downloadingPdf])

  const isConflict = errorKey === 'apiData.errors.conflict'

  return (
    <div className="stack">
      <PageHeader
        title={t('apiReports.detailTitle')}
        description={t('apiReports.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/reports">
            {t('apiReports.backToList')}
          </Link>
          {uid && (
            <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}`}>
              {t('apiReviews.openInvestigation')}
            </Link>
          )}
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {report && (
            <>
              <Button tone="outline" onClick={handleDownloadJson}>
                <FileJson size={16} aria-hidden="true" />
                {t('apiReports.downloadJson')}
              </Button>
              <Button
                tone="primary"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
              >
                <Download size={16} aria-hidden="true" />
                {downloadingPdf ? t('apiReports.downloadingPdf') : t('apiReports.downloadPdf')}
              </Button>
            </>
          )}
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiReports.dynamicGenerationNotice')}</Alert>
      {downloadSuccessKey && <Alert tone="success">{t(downloadSuccessKey)}</Alert>}
      {downloadErrorKey && <Alert tone="error">{t(downloadErrorKey)}</Alert>}

      {loading && <LoadingSpinner />}
      {!loading && errorKey && (
        <Alert tone={isConflict ? 'warning' : 'error'}>
          {isConflict ? t('apiReports.unavailableConflict') : t(errorKey)}
        </Alert>
      )}

      {!loading && !errorKey && report && (
        <>
          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2>{t('apiReports.metadataHeading')}</h2>
              <span
                className="conn-badge"
                style={{
                  ['--tone' as string]:
                    report.classification === 'officer-reviewed'
                      ? 'var(--success)'
                      : 'var(--warning)',
                }}
              >
                {t('apiReports.classifications.' + report.classification)}
              </span>
            </div>
            <dl className="conn-kv">
              <div style={{ gridColumn: 'span 2' }}>
                <dt>{t('apiInvestigations.colUid')}</dt>
                <dd className="conn-mono">{report.id}</dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.colStatus')}</dt>
                <dd>{report.status}</dd>
              </div>
              <div>
                <dt>{t('apiReports.generatedAtLabel')}</dt>
                <dd>{formatIstDateTime(report.generatedUtc, i18n.language)}</dd>
              </div>
              <div>
                <dt>{t('apiReports.pdfFontNoteLabel')}</dt>
                <dd>{t('apiReports.pdfFontNoteValue')}</dd>
              </div>
            </dl>
            <div className="stack">
              <h3>{t('apiReports.summaryHeading')}</h3>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {report.summary}
              </p>
            </div>
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiReports.officerReviewHeading')}</h2>
            {report.officerReview ? (
              <dl className="conn-kv">
                <div>
                  <dt>{t('apiReports.reviewerLabel')}</dt>
                  <dd className="conn-mono">{report.officerReview.reviewer}</dd>
                </div>
                <div>
                  <dt>{t('apiReviews.decisionLabel')}</dt>
                  <dd>{report.officerReview.decision}</dd>
                </div>
                <div>
                  <dt>{t('apiReports.reviewTimestampLabel')}</dt>
                  <dd>{formatIstDateTime(report.officerReview.timestamp, i18n.language)}</dd>
                </div>
                <div>
                  <dt>{t('apiReviews.commentLabel')}</dt>
                  <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {report.officerReview.comment}
                  </dd>
                </div>
                {report.officerReview.verifiedFindings && (
                  <div>
                    <dt>{t('apiReviews.findingsLabel')}</dt>
                    <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      {report.officerReview.verifiedFindings}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <Alert tone="info">{t('apiReports.noOfficerReviewYet')}</Alert>
            )}
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiReports.indicatorsHeading', { count: report.extractedIndicators.length })}</h2>
            {report.extractedIndicators.length === 0 ? (
              <p>{t('apiReports.noneRecorded')}</p>
            ) : (
              <ul className="stack" style={{ paddingLeft: '1.25rem', margin: 0 }}>
                {report.extractedIndicators.map((ind, idx) => (
                  <li key={idx} className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                    {renderIndicatorValue(ind)}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiReports.evidenceHeading', { count: report.evidence.length })}</h2>
            {report.evidence.length === 0 ? (
              <p>{t('apiReports.noneRecorded')}</p>
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label={t('apiReports.evidenceHeading', { count: report.evidence.length })}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiEvidence.colId')}</th>
                      <th scope="col">{t('apiEvidence.colKind')}</th>
                      <th scope="col">{t('apiEvidence.colSize')}</th>
                      <th scope="col">{t('apiEvidence.colDigest')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.evidence.map((ev) => (
                      <tr key={ev.id}>
                        <td className="conn-mono">
                          <Link
                            to={`/evidence/${encodeURIComponent(ev.id)}?caseId=${encodeURIComponent(ev.caseId)}`}
                          >
                            {ev.id.slice(0, 12)}…
                          </Link>
                        </td>
                        <td>{ev.kind}</td>
                        <td>{ev.size} B</td>
                        <td className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                          {ev.digest}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiReports.structuredSectionsHeading')}</h2>
            <details>
              <summary>{t('apiReports.sectionObservedSubmission')}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.observedSubmission} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionOfflineAnalysis')}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.offlineAnalysis} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionAutomatedSuggestions')}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.automatedSuggestions} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionPriority')}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.priority} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionLinkedGroups', { count: report.linkedGroups.length })}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.linkedGroups} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionUnknown', { count: report.unknownItems.length })}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.unknownItems} />
              </div>
            </details>
            <details>
              <summary>{t('apiReports.sectionExecutions', { count: report.executions.length })}</summary>
              <div style={{ paddingTop: '0.75rem' }}>
                <StructuredDataView value={report.executions} />
              </div>
            </details>
          </Card>
        </>
      )}
    </div>
  )
}
