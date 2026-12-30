import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiUploads } from '../../../services'
import {
  API_UPLOAD_LIMITS,
  type ApiUploadPreview,
  type ApiUploadResult,
} from '../../../services/http/mappers/uploads'
import { useAuth } from '../../../store/auth'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner, SearchInput } from '../../../components/ui/Controls'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import {
  apiErrorTranslationKey,
  canMutateApiData,
  sanitizeCsvCell,
  triggerTextDownload,
} from './apiErrorText'
import '../../../styles/complaints.css'

const CSV_TEMPLATE =
  '\uFEFF' +
  [
    [
      'Acknowledgement No.',
      'Category',
      'Sub Category',
      'Crime Additional Information',
      'Suspect Mobile',
      'Suspect URL',
      'Suspect UPI ID',
      'District',
    ].join(','),
    [
      'NCRP-SAMPLE-001',
      'Online Financial Fraud',
      'UPI Fraud',
      '"Suspicious payment link received: https://phish-demo.example asking for KYC update."',
      '9876543210',
      'https://phish-demo.example/kyc',
      'sample@ybl',
      'Chennai',
    ].join(','),
    [
      'NCRP-SAMPLE-002',
      'Cyber Crime',
      'Investment Fraud',
      '"போலி முதலீட்டு தளம் https://invest-demo.example மூலம் பணம் கேட்கப்பட்டது."',
      '9876543211',
      'https://invest-demo.example',
      'demo-invest@oksbi',
      'Coimbatore',
    ].join(','),
  ].join('\r\n') +
  '\r\n'

type Stage = 1 | 2 | 3 | 4
type StatusFilter = 'all' | 'valid' | 'duplicate' | 'invalid'

const PAGE_SIZE = 20

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function ConnectedComplaintImportPage() {
  const { t } = useTranslation()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [stage, setStage] = useState<Stage>(1)
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ApiUploadPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [page, setPage] = useState(1)

  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<ApiUploadResult | null>(null)

  const filteredRows = useMemo(() => {
    if (!preview) return []
    const needle = search.trim().toLowerCase()
    return preview.rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false
      if (!needle) return true
      return (
        row.complaintRef.toLowerCase().includes(needle) ||
        row.descriptionPreview.toLowerCase().includes(needle) ||
        (row.category ?? '').toLowerCase().includes(needle) ||
        row.source.toLowerCase().includes(needle) ||
        row.errors.some((e) => e.toLowerCase().includes(needle))
      )
    })
  }, [preview, search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pagedRows = filteredRows.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  async function processSelectedFile(selected: File | null) {
    setErrorMsg(null)
    setPreview(null)
    setResult(null)
    setSearch('')
    setStatusFilter('all')
    setPage(1)

    if (!selected) {
      setFile(null)
      return
    }

    const lower = selected.name.toLowerCase()
    const allowed = API_UPLOAD_LIMITS.allowedExtensions.some((ext) =>
      lower.endsWith(ext),
    )
    if (!allowed) {
      setFile(null)
      setErrorMsg(t('apiData.uploads.unsupportedType'))
      return
    }
    if (selected.size === 0) {
      setFile(null)
      setErrorMsg(t('apiData.uploads.emptyFile'))
      return
    }
    if (selected.size > API_UPLOAD_LIMITS.maxFileBytes) {
      setFile(null)
      setErrorMsg(t('apiData.uploads.tooLarge'))
      return
    }

    setFile(selected)
    setPreviewLoading(true)
    try {
      const data = await apiUploads.previewComplaints(selected)
      setPreview(data)
      setStage(2)
    } catch (cause) {
      const message =
        cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string'
          ? cause.message
          : null
      const code =
        cause && typeof cause === 'object' && 'code' in cause ? cause.code : null
      setErrorMsg(
        code === 'bad_request' && message
          ? message
          : t(apiErrorTranslationKey(cause)),
      )
      setStage(1)
    } finally {
      setPreviewLoading(false)
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    void processSelectedFile(event.target.files?.[0] ?? null)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (!canMutate || previewLoading) return
    const dropped = event.dataTransfer.files?.[0] ?? null
    void processSelectedFile(dropped)
  }

  async function handleConfirmImport() {
    if (!file || importing || !canMutate) return
    setImporting(true)
    setErrorMsg(null)
    try {
      const res = await apiUploads.uploadComplaints(file)
      setResult(res)
      setStage(4)
    } catch (cause) {
      setErrorMsg(t(apiErrorTranslationKey(cause)))
    } finally {
      setImporting(false)
    }
  }

  function resetAll() {
    setStage(1)
    setFile(null)
    setPreview(null)
    setResult(null)
    setErrorMsg(null)
    setSearch('')
    setStatusFilter('all')
    setPage(1)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleDownloadErrors() {
    if (!result || result.errors.length === 0) return
    const header = ['row', 'complaint_ref', 'reason'].map(sanitizeCsvCell).join(',')
    const lines = result.errors.map((err) =>
      [String(err.row), err.complaintRef ?? '', err.reason]
        .map(sanitizeCsvCell)
        .join(','),
    )
    triggerTextDownload(
      '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n',
      'tn-cyber-import-errors.csv',
      'text/csv;charset=utf-8',
    )
  }

  const steps: { num: Stage; label: string }[] = [
    { num: 1, label: t('bulkImportUi.steps.select') },
    { num: 2, label: t('bulkImportUi.steps.preview') },
    { num: 3, label: t('bulkImportUi.steps.confirm') },
    { num: 4, label: t('bulkImportUi.steps.results') },
  ]

  return (
    <div className="cmp-root">
      <PageHeader
        title={t('shell.bulkImport')}
        description={t('bulkImportUi.subtitle')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button
            tone="outline"
            onClick={() =>
              triggerTextDownload(
                CSV_TEMPLATE,
                'tn-cyber-ncrp-template.csv',
                'text/csv;charset=utf-8',
              )
            }
          >
            <Download size={16} aria-hidden="true" />
            {t('apiData.uploads.downloadTemplate')}
          </Button>
          <Link className="btn outline" to="/complaints">
            {t('apiData.complaints.backToList')}
          </Link>
        </div>
      </PageHeader>

      {!canMutate && <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>}

      <ol className="cmp-stepper cmp-stepper-4" aria-label={t('bulkImportUi.progressLabel')}>
        {steps.map((step) => {
          const state =
            stage === step.num ? 'current' : stage > step.num ? 'done' : 'upcoming'
          return (
            <li
              key={step.num}
              className="cmp-step"
              data-state={state}
              aria-current={stage === step.num ? 'step' : undefined}
            >
              <span className="cmp-step-num" aria-hidden="true">
                {stage > step.num ? <CheckCircle2 size={14} /> : step.num}
              </span>
              <span>{step.label}</span>
            </li>
          )
        })}
      </ol>

      {errorMsg && <Alert tone="error">{errorMsg}</Alert>}

      {/* Stage 1: Select File */}
      {stage === 1 && (
        <Card className="cmp-panel">
          <div
            className="cmp-dropzone"
            data-dragging={dragging}
            onDragOver={(e) => {
              e.preventDefault()
              if (canMutate && !previewLoading) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <FileSpreadsheet aria-hidden="true" />
            <div>
              <strong style={{ display: 'block', color: 'var(--ink)' }}>
                {t('bulkImportUi.dropTitle')}
              </strong>
              <small>{t('bulkImportUi.dropHint')}</small>
            </div>
            <input
              ref={fileInputRef}
              id="api-upload-file"
              type="file"
              accept=".csv,.xlsx"
              hidden
              disabled={!canMutate || previewLoading}
              onChange={handleFileInput}
            />
            <Button
              tone="primary"
              disabled={!canMutate || previewLoading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} aria-hidden="true" />
              {t('bulkImportUi.browseButton')}
            </Button>
            {previewLoading && <LoadingSpinner />}
          </div>
          <Alert tone="info">{t('bulkImportUi.supportedFormatsNote')}</Alert>
        </Card>
      )}

      {/* Stage 2: Preview & Validate */}
      {stage === 2 && preview && (
        <div className="stack">
          <Card className="cmp-panel">
            <div className="cmp-file-card">
              <div className="cmp-file-meta">
                <FileSpreadsheet size={24} aria-hidden="true" style={{ color: 'var(--primary)' }} />
                <div>
                  <strong>{preview.filename}</strong>
                  <small>
                    {formatBytes(preview.fileSize)} ·{' '}
                    {t('bulkImportUi.recordCount', { count: preview.totalRecords })}
                  </small>
                </div>
              </div>
              <Button tone="outline" onClick={resetAll}>
                {t('bulkImportUi.changeFile')}
              </Button>
            </div>

            <Alert tone="info">{t('bulkImportUi.previewReadOnlyNote')}</Alert>

            <dl className="cmp-import-stats">
              <div className="cmp-stat-card">
                <dt>{t('apiData.uploads.colTotal')}</dt>
                <dd>{preview.totalRecords}</dd>
              </div>
              <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--success)' }}>
                <dt>{t('bulkImportUi.counts.valid')}</dt>
                <dd>{preview.validCount}</dd>
              </div>
              <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--warning)' }}>
                <dt>{t('apiData.uploads.colDuplicates')}</dt>
                <dd>{preview.duplicateCount}</dd>
              </div>
              <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--error)' }}>
                <dt>{t('apiData.uploads.colInvalid')}</dt>
                <dd>{preview.invalidCount}</dd>
              </div>
            </dl>

            <div className="stack" style={{ gap: '0.5rem' }}>
              <h3>{t('bulkImportUi.columnMappingHeading')}</h3>
              <div className="cmp-mapping-chips">
                {preview.columnMapping.map((col) => (
                  <span key={col.sourceColumn} className="cmp-map-chip" data-kind={col.status}>
                    <span>{col.sourceColumn}</span>
                    {col.status === 'mapped' && col.targetField && (
                      <>
                        <span aria-hidden="true">→</span>
                        <strong>{t('bulkImportUi.targets.' + col.targetField)}</strong>
                      </>
                    )}
                    {col.status === 'suspect' && (
                      <>
                        <span aria-hidden="true">→</span>
                        <strong>{t('bulkImportUi.targets.suspect_details')}</strong>
                      </>
                    )}
                    {col.status === 'preserved' && (
                      <small>({t('bulkImportUi.preservedTag')})</small>
                    )}
                  </span>
                ))}
              </div>
            </div>

            <div className="cmp-preview-controls">
              <SearchInput
                label={t('bulkImportUi.searchPreview')}
                value={search}
                onValue={(val) => {
                  setSearch(val)
                  setPage(1)
                }}
              />
              <div className="cmp-filter-pills" role="group" aria-label={t('bulkImportUi.filterByStatus')}>
                {(['all', 'valid', 'duplicate', 'invalid'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    className="cmp-pill"
                    aria-pressed={statusFilter === status}
                    onClick={() => {
                      setStatusFilter(status)
                      setPage(1)
                    }}
                  >
                    {t('bulkImportUi.filters.' + status)}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="table-wrap"
              role="region"
              aria-label={t('bulkImportUi.previewTableLabel')}
              tabIndex={0}
            >
              <table className="cmp-table">
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.uploads.colRow')}</th>
                    <th scope="col">{t('apiData.complaints.colRef')}</th>
                    <th scope="col">{t('apiData.complaints.colCategory')}</th>
                    <th scope="col">{t('apiData.complaints.colNarrative')}</th>
                    <th scope="col">{t('apiData.complaints.colStatus')}</th>
                    <th scope="col">{t('bulkImportUi.colIssues')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                        {t('bulkImportUi.noMatchingRows')}
                      </td>
                    </tr>
                  ) : (
                    pagedRows.map((row) => {
                      const tone =
                        row.status === 'valid'
                          ? 'var(--success)'
                          : row.status === 'duplicate'
                            ? 'var(--warning)'
                            : 'var(--error)'
                      return (
                        <tr key={row.row}>
                          <td>{row.row}</td>
                          <td className="cmp-mono">{row.complaintRef || '—'}</td>
                          <td>{row.category || '—'}</td>
                          <td className="cmp-wrap">
                            {row.descriptionPreview || '—'}
                            {row.descriptionLength > 240 && (
                              <small style={{ display: 'block', marginTop: '0.2rem' }}>
                                {t('bulkImportUi.fullLengthNote', {
                                  count: row.descriptionLength,
                                })}
                              </small>
                            )}
                          </td>
                          <td>
                            <span className="cmp-badge" style={{ ['--tone' as string]: tone }}>
                              {t('bulkImportUi.rowStatus.' + row.status)}
                            </span>
                          </td>
                          <td>
                            {row.errors.length > 0 ? (
                              <ul className="cmp-row-errors">
                                {row.errors.map((err, idx) => (
                                  <li key={idx}>{err}</li>
                                ))}
                              </ul>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredRows.length > PAGE_SIZE && (
              <div className="cmp-table-foot">
                <small>
                  {t('apiData.pagination', {
                    page: currentPage,
                    totalPages,
                    total: filteredRows.length,
                  })}
                </small>
                <Pagination page={currentPage} pages={totalPages} onPage={setPage} />
              </div>
            )}

            <div className="cmp-step-actions">
              <Button tone="outline" onClick={resetAll}>
                <ArrowLeft size={16} aria-hidden="true" />
                {t('bulkImportUi.backToSelect')}
              </Button>
              <Button
                tone="primary"
                disabled={!canMutate || preview.validCount === 0}
                onClick={() => setStage(3)}
              >
                {t('bulkImportUi.continueConfirm')}
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Stage 3: Confirm Import */}
      {stage === 3 && preview && (
        <Card className="cmp-panel">
          <h2>{t('bulkImportUi.confirmHeading')}</h2>
          <p>{t('bulkImportUi.confirmSummary', { filename: preview.filename })}</p>

          <dl className="cmp-import-stats">
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--success)' }}>
              <dt>{t('bulkImportUi.readyToImport')}</dt>
              <dd>{preview.validCount}</dd>
            </div>
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--warning)' }}>
              <dt>{t('bulkImportUi.skippedDuplicates')}</dt>
              <dd>{preview.duplicateCount}</dd>
            </div>
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--error)' }}>
              <dt>{t('bulkImportUi.rejectedInvalid')}</dt>
              <dd>{preview.invalidCount}</dd>
            </div>
          </dl>

          <Alert tone="info">{t('bulkImportUi.confirmPreservationNote')}</Alert>

          <div className="cmp-step-actions">
            <Button tone="outline" disabled={importing} onClick={() => setStage(2)}>
              <ArrowLeft size={16} aria-hidden="true" />
              {t('bulkImportUi.backToPreview')}
            </Button>
            <Button
              tone="primary"
              loading={importing}
              disabled={!canMutate || preview.validCount === 0}
              onClick={() => void handleConfirmImport()}
            >
              <Upload size={16} aria-hidden="true" />
              {importing
                ? t('apiData.uploads.uploading')
                : t('bulkImportUi.confirmImportButton', { count: preview.validCount })}
            </Button>
          </div>
        </Card>
      )}

      {/* Stage 4: Results */}
      {stage === 4 && result && (
        <Card className="cmp-panel">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{t('bulkImportUi.resultsHeading')}</h2>
            {result.errors.length > 0 && (
              <Button tone="outline" onClick={handleDownloadErrors}>
                <Download size={16} aria-hidden="true" />
                {t('apiData.uploads.downloadErrors')}
              </Button>
            )}
          </div>

          <Alert tone={result.imported > 0 ? 'success' : 'warning'}>
            {t('bulkImportUi.resultsBanner', {
              imported: result.imported,
              total: result.totalRecords,
              filename: result.filename,
            })}
          </Alert>

          <dl className="cmp-import-stats">
            <div className="cmp-stat-card">
              <dt>{t('apiData.uploads.colTotal')}</dt>
              <dd>{result.totalRecords}</dd>
            </div>
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--success)' }}>
              <dt>{t('apiData.uploads.colImported')}</dt>
              <dd>{result.imported}</dd>
            </div>
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--warning)' }}>
              <dt>{t('bulkImportUi.skippedDuplicates')}</dt>
              <dd>{result.duplicates}</dd>
            </div>
            <div className="cmp-stat-card" style={{ ['--tone' as string]: 'var(--error)' }}>
              <dt>{t('bulkImportUi.rejectedInvalid')}</dt>
              <dd>{result.invalid}</dd>
            </div>
          </dl>

          {result.duplicates > 0 && (
            <small>
              {t('bulkImportUi.duplicateBreakdown', {
                database: result.duplicateExisting,
                file: result.duplicateInFile,
              })}
            </small>
          )}

          {result.errors.length > 0 && (
            <div
              className="table-wrap"
              role="region"
              aria-label={t('apiData.uploads.errorsHeading')}
              tabIndex={0}
            >
              <table className="cmp-table">
                <thead>
                  <tr>
                    <th scope="col">{t('apiData.uploads.colRow')}</th>
                    <th scope="col">{t('apiData.complaints.colRef')}</th>
                    <th scope="col">{t('apiData.uploads.colReason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.errors.map((err, idx) => (
                    <tr key={`${err.row}-${idx}`}>
                      <td>{err.row}</td>
                      <td className="cmp-mono">{err.complaintRef ?? '—'}</td>
                      <td className="cmp-wrap">{err.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="cmp-step-actions">
            <Button tone="outline" onClick={resetAll}>
              {t('bulkImportUi.importAnother')}
            </Button>
            <Link className="btn primary" to="/complaints">
              {t('apiData.complaints.backToList')}
            </Link>
          </div>
        </Card>
      )}
    </div>
  )
}
