import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { Download, Upload } from 'lucide-react'
import Papa from 'papaparse'
import { useTranslation } from 'react-i18next'
import { apiUploads } from '../../../services'
import {
  API_UPLOAD_LIMITS,
  type ApiUploadResult,
} from '../../../services/http/mappers/uploads'
import { useAuth } from '../../../store/auth'
import { Alert, Card } from '../../../components/ui/Display'
import { Button } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import {
  apiErrorTranslationKey,
  canMutateApiData,
  sanitizeCsvCell,
  triggerTextDownload,
} from './apiErrorText'

const CSV_TEMPLATE =
  '\uFEFF' +
  [
    ['complaint_ref', 'description', 'source', 'category'].join(','),
    [
      'TN-SAMPLE-API-001',
      '"Suspicious link received: https://phish-demo.example asking for KYC update."',
      'bulk_upload',
      'kyc',
    ].join(','),
    [
      'TN-SAMPLE-API-002',
      '"போலி முதலீட்டு தளம் https://invest-demo.example மூலம் பணம் கேட்கப்பட்டது."',
      'bulk_upload',
      'investment',
    ].join(','),
  ].join('\r\n') +
  '\r\n'

const NCRP_COLUMN_ALIASES: Record<string, string[]> = {
  complaint_ref: [
    'complaint_ref',
    'acknowledgement no',
    'acknowledgement no.',
    'acknowledgment no',
    'ack no',
    'ack_no',
    'complaint id',
    'complaint_id',
    'ncrp id',
    'reference no',
  ],
  description: [
    'description',
    'crime additional information',
    'additional information',
    'incident details',
    'complaint description',
    'modus operandi',
    'suspect details',
    'suspect name',
    'suspect mobile',
    'suspect phone',
    'suspect email',
    'suspect url',
    'suspect website',
    'suspect social handle',
    'suspect upi',
    'suspect upi id',
    'suspect account',
    'suspect bank account',
    'suspect wallet',
  ],
}

interface ClientPreview {
  headers: string[]
  rows: string[][]
  missingColumns: string[]
  totalPreviewRows: number
}

export function ConnectedComplaintImportPage() {
  const { t } = useTranslation()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ClientPreview | null>(null)
  const [clientError, setClientError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [result, setResult] = useState<ApiUploadResult | null>(null)

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null
    setFile(null)
    setPreview(null)
    setClientError(null)
    setUploadError(null)
    setResult(null)
    if (!selected) return

    const lower = selected.name.toLowerCase()
    const allowed = API_UPLOAD_LIMITS.allowedExtensions.some((ext) =>
      lower.endsWith(ext),
    )
    if (!allowed) {
      setClientError('apiData.uploads.unsupportedType')
      return
    }
    if (selected.size === 0) {
      setClientError('apiData.uploads.emptyFile')
      return
    }
    if (selected.size > API_UPLOAD_LIMITS.maxFileBytes) {
      setClientError('apiData.uploads.tooLarge')
      return
    }

    setFile(selected)

    // Safe read-only CSV preview; formulas are never evaluated.
    if (lower.endsWith('.csv')) {
      try {
        const text = (await selected.text()).replace(/^\uFEFF/, '')
        const parsed = Papa.parse<string[]>(text, {
          skipEmptyLines: true,
          dynamicTyping: false,
          preview: 11,
        })
        const headers = (parsed.data[0] ?? []).map((h) =>
          String(h ?? '').trim().toLowerCase(),
        )
        const missing = API_UPLOAD_LIMITS.requiredColumns.filter((col) => {
          const accepted = NCRP_COLUMN_ALIASES[col] ?? [col]
          return !accepted.some((alias) => headers.includes(alias))
        })
        setPreview({
          headers,
          rows: parsed.data.slice(1, 6),
          missingColumns: missing,
          totalPreviewRows: Math.max(0, parsed.data.length - 1),
        })
      } catch {
        setPreview(null)
      }
    }
  }

  const handleUpload = async () => {
    if (!file || uploading || !canMutate) return
    if (preview && preview.missingColumns.length > 0) {
      setClientError('apiData.uploads.missingColumns')
      return
    }
    setUploading(true)
    setUploadError(null)
    setResult(null)
    try {
      const response = await apiUploads.uploadComplaints(file)
      setResult(response)
    } catch (err) {
      setUploadError(apiErrorTranslationKey(err))
    } finally {
      setUploading(false)
    }
  }

  const handleDownloadErrors = () => {
    if (!result || result.errors.length === 0) return
    const header = ['row', 'complaint_ref', 'reason'].map(sanitizeCsvCell).join(',')
    const lines = result.errors.map((err) =>
      [String(err.row), err.complaintRef ?? '', err.reason]
        .map(sanitizeCsvCell)
        .join(','),
    )
    triggerTextDownload(
      '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n',
      'tn-cyber-api-import-errors.csv',
      'text/csv;charset=utf-8',
    )
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.bulkImport')}
        description={t('apiData.uploads.description')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button
            tone="outline"
            onClick={() =>
              triggerTextDownload(
                CSV_TEMPLATE,
                'tn-cyber-api-complaints-template.csv',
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

      <Alert tone="info">{t('apiData.uploads.serverLimitsNotice')}</Alert>
      {!canMutate && <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>}

      <Card className="shell-panel stack">
        <div className="field">
          <label htmlFor="api-upload-file">{t('apiData.uploads.selectFile')}</label>
          <input
            id="api-upload-file"
            type="file"
            accept=".csv,.xlsx"
            disabled={!canMutate || uploading}
            onChange={(e) => void handleFileChange(e)}
          />
          <small>{t('apiData.uploads.requiredColsHint')}</small>
        </div>

        {clientError && <Alert tone="error">{t(clientError)}</Alert>}
        {uploadError && <Alert tone="error">{t(uploadError)}</Alert>}

        {preview && (
          <div className="stack">
            <h3>{t('apiData.uploads.clientPreviewHeading')}</h3>
            <small>{t('apiData.uploads.clientPreviewNote')}</small>
            {preview.missingColumns.length > 0 && (
              <Alert tone="error">
                {t('apiData.uploads.missingColumnsList', {
                  columns: preview.missingColumns.join(', '),
                })}
              </Alert>
            )}
            <div className="table-wrap" role="region" aria-label={t('apiData.uploads.clientPreviewHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {preview.headers.map((h, i) => (
                      <th key={`${h}-${i}`} scope="col">{h || `col_${i + 1}`}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, ri) => (
                    <tr key={ri}>
                      {preview.headers.map((_, ci) => (
                        <td key={ci} style={{ maxWidth: '18rem', overflowWrap: 'anywhere' }}>
                          {row[ci] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div>
          <Button
            tone="primary"
            disabled={
              !canMutate ||
              !file ||
              uploading ||
              Boolean(preview && preview.missingColumns.length > 0)
            }
            onClick={() => void handleUpload()}
          >
            <Upload size={16} aria-hidden="true" />
            {uploading
              ? t('apiData.uploads.uploading')
              : t('apiData.uploads.uploadButton')}
          </Button>
        </div>
      </Card>

      {result && (
        <Card className="shell-panel stack">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{t('apiData.uploads.resultHeading')}</h2>
            {result.errors.length > 0 && (
              <Button tone="outline" onClick={handleDownloadErrors}>
                <Download size={16} aria-hidden="true" />
                {t('apiData.uploads.downloadErrors')}
              </Button>
            )}
          </div>
          <dl className="conn-kv">
            <div>
              <dt>{t('apiData.uploads.colFilename')}</dt>
              <dd className="conn-mono">{result.filename}</dd>
            </div>
            <div>
              <dt>{t('apiData.uploads.colTotal')}</dt>
              <dd>{result.totalRecords}</dd>
            </div>
            <div>
              <dt>{t('apiData.uploads.colImported')}</dt>
              <dd>{result.imported}</dd>
            </div>
            <div>
              <dt>{t('apiData.uploads.colDuplicates')}</dt>
              <dd>{result.duplicates}</dd>
            </div>
            <div>
              <dt>{t('apiData.uploads.colInvalid')}</dt>
              <dd>{result.invalid}</dd>
            </div>
          </dl>

          {result.errors.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('apiData.uploads.errorsHeading')} tabIndex={0}>
              <table>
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
                      <td className="conn-mono">{err.complaintRef ?? '—'}</td>
                      <td>{err.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <Link className="btn primary" to="/complaints">
              {t('apiData.complaints.backToList')}
            </Link>
          </div>
        </Card>
      )}
    </div>
  )
}
