import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { InvestigationReport } from '../../types/domain/models'
import { generateReportPdfBytes } from '../../services/mock/reports/pdfExport'
import { canonicalJson } from '../../services/mock/artifacts/serialization'
import { Button } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  ErrorState,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { formatIstDateTime } from '../dashboard/utils/format'
import '../../styles/reports.css'
import '../../styles/report-print.css'

export function ReportPreviewPage() {
  const { reportId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [report, setReport] = useState<InvestigationReport | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.reports.get(reportId).then(
      (res) => {
        if (cancelled) return
        setReport(res)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setReport(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [reportId, revision])

  function downloadBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  function handleDownloadJson() {
    if (!report) return
    const payload = report.snapshot ?? report
    downloadBlob(
      new Blob([canonicalJson(payload)], { type: 'application/json' }),
      `${report.id}.json`,
    )
  }

  function handleDownloadPdf() {
    if (!report?.snapshot) return
    const bytes = generateReportPdfBytes(report.snapshot)
    downloadBlob(
      new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
      `${report.id}.pdf`,
    )
  }

  if (loading && !report) {
    return (
      <div className="rep-root">
        <Card className="rep-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !report) {
    return (
      <div className="rep-root">
        <Card className="rep-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>{error ? t(error.translationKey) : t('mock.errors.not_found')}</p>
            <Link className="btn primary" to="/reports">
              {t('reportFlow.backToRepository')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const snap = report.snapshot

  return (
    <div className="rep-root">
      <div className="rep-header rep-no-print">
        <PageHeader
          title={t('reportFlow.previewTitle')}
          description={`${report.id} · v${report.version ?? 1}`}
        />
        <div className="rep-header-actions">
          <Link className="btn outline" to="/reports">
            <ArrowLeft aria-hidden="true" />
            {t('reportFlow.backToRepository')}
          </Link>
          {snap && (
            <Button tone="primary" onClick={handleDownloadPdf}>
              <Download aria-hidden="true" />
              {t('reportFlow.actions.downloadPdf')}
            </Button>
          )}
          <Button tone="outline" onClick={handleDownloadJson}>
            <Download aria-hidden="true" />
            {t('reportFlow.actions.downloadJson')}
          </Button>
          <Button tone="outline" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            {t('reportFlow.actions.print')}
          </Button>
        </div>
      </div>

      <div className="rep-no-print">
        <Alert tone="info">{t('reportFlow.tamilPdfNote')}</Alert>
      </div>

      <article className="rep-sheet">
        <div className="rep-banner">
          <div>
            <h2>TN Cyber Intelligence — Investigation Report</h2>
            <small>
              {report.id} · v{report.version ?? 1} ·{' '}
              {formatIstDateTime(report.createdAt, i18n.language)}
            </small>
          </div>
          <span className="rep-badge">
            {t(
              'reportFlow.types.' +
                (report.reportType ?? report.classification),
              { defaultValue: report.classification },
            )}
          </span>
        </div>

        <section className="rep-section">
          <h3>Executive Summary</h3>
          <p>{snap?.executiveSummary ?? report.summary}</p>
        </section>

        {!snap ? (
          <section className="rep-section">
            <Alert tone="warning">
              Legacy seeded report: structured snapshot sections were not
              recorded in this historical entry. Use Generate Report to create a
              new versioned snapshot.
            </Alert>
          </section>
        ) : (
          <>
            <section className="rep-section">
              <h3>Investigation Scope</h3>
              <dl className="rep-meta-grid">
                <div className="rep-meta-item">
                  <dt>Investigation</dt>
                  <dd className="rep-mono">{snap.investigationId}</dd>
                </div>
                <div className="rep-meta-item">
                  <dt>Execution status</dt>
                  <dd>{snap.executionStatus}</dd>
                </div>
                <div className="rep-meta-item">
                  <dt>Review status</dt>
                  <dd>{snap.reviewStatus}</dd>
                </div>
                <div className="rep-meta-item">
                  <dt>Indicators</dt>
                  <dd>{snap.scopeSummary.indicatorCount}</dd>
                </div>
              </dl>
            </section>

            <section className="rep-section">
              <h3>Explainable Risk Summary</h3>
              <dl className="rep-meta-grid">
                <div className="rep-meta-item">
                  <dt>Score</dt>
                  <dd>
                    {snap.riskSummary.score !== null
                      ? `${snap.riskSummary.score}/100`
                      : 'Not assessed'}
                  </dd>
                </div>
                <div className="rep-meta-item">
                  <dt>Level</dt>
                  <dd>{snap.riskSummary.level ?? '—'}</dd>
                </div>
                <div className="rep-meta-item">
                  <dt>Policy version</dt>
                  <dd className="rep-mono">
                    {snap.riskSummary.modelVersion ?? 'legacy'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rep-section">
              <h3>Evidence Hash Manifest</h3>
              {snap.evidenceManifest.length === 0 ? (
                <small>No evidence records linked.</small>
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  aria-label="Evidence Hash Manifest"
                  tabIndex={0}
                >
                  <table className="rep-table">
                    <thead>
                      <tr>
                        <th scope="col">ID</th>
                        <th scope="col">Type</th>
                        <th scope="col">Integrity</th>
                        <th scope="col">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snap.evidenceManifest.map((ev) => (
                        <tr key={ev.id}>
                          <td className="rep-mono">{ev.id}</td>
                          <td>{ev.artifactType}</td>
                          <td>{ev.integrity}</td>
                          <td className="rep-mono">{ev.sha256}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rep-section">
              <h3>Officer Review</h3>
              {!snap.officerReview ? (
                <p>No officer review decision recorded yet (Preliminary).</p>
              ) : (
                <p>
                  <strong>{snap.officerReview.decision.toUpperCase()}</strong> by{' '}
                  {snap.officerReview.reviewerName} (rev{' '}
                  {snap.officerReview.revision}): {snap.officerReview.comment}
                </p>
              )}
            </section>

            <section className="rep-section">
              <h3>Limitations & Disclaimer</h3>
              <ul className="spc-limits">
                {snap.limitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
              <small>{snap.disclaimer}</small>
            </section>
          </>
        )}
      </article>
    </div>
  )
}
