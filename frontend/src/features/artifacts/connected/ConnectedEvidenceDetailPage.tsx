import { useCallback, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Check, Copy, Download, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiEvidence } from '../../../services'
import {
  computeBrowserSha256Hex,
  type ApiEvidenceVerifyResult,
} from '../../../services/http/mappers/evidence'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedEvidenceDetailPage() {
  const { t, i18n } = useTranslation()
  const { evidenceId = '' } = useParams<{ evidenceId: string }>()
  const [searchParams] = useSearchParams()
  const caseId = searchParams.get('caseId') ?? ''

  const [copied, setCopied] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<ApiEvidenceVerifyResult | null>(null)
  const [browserSha, setBrowserSha] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  const { data: meta, loading, errorKey } = useApiQuery(
    `evidence-meta:${caseId}:${evidenceId}`,
    async (signal) => {
      const list = await apiEvidence.list(caseId, signal)
      return list.find((item) => item.id === evidenceId) ?? null
    },
    Boolean(caseId && evidenceId),
  )

  const handleVerify = useCallback(async () => {
    if (!evidenceId || verifying) return
    setVerifying(true)
    setActionError(null)
    try {
      const res = await apiEvidence.verify(evidenceId)
      setVerifyResult(res)
    } catch (err) {
      setActionError(apiErrorTranslationKey(err))
    } finally {
      setVerifying(false)
    }
  }, [evidenceId, verifying])

  const handleDownload = useCallback(async () => {
    if (!evidenceId || downloading) return
    setDownloading(true)
    setActionError(null)
    try {
      const blob = await apiEvidence.download(evidenceId)
      const computed = await computeBrowserSha256Hex(blob)
      setBrowserSha(computed)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = meta?.suggestedFileName ?? `${evidenceId}.bin`
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setActionError(apiErrorTranslationKey(err))
    } finally {
      setDownloading(false)
    }
  }, [evidenceId, downloading, meta])

  const handleCopyDigest = async () => {
    if (!meta?.digest) return
    try {
      await navigator.clipboard.writeText(meta.digest)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('apiEvidence.detailTitle')}
        description={t('apiEvidence.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to={caseId ? `/evidence?caseId=${encodeURIComponent(caseId)}` : '/evidence'}>
            {t('apiEvidence.backToList')}
          </Link>
          <Button tone="outline" disabled={verifying} onClick={() => void handleVerify()}>
            <ShieldCheck size={16} aria-hidden="true" />
            {verifying ? t('apiEvidence.verifying') : t('apiEvidence.verifyAction')}
          </Button>
          <Button tone="primary" disabled={downloading} onClick={() => void handleDownload()}>
            <Download size={16} aria-hidden="true" />
            {downloading ? t('apiEvidence.downloading') : t('apiEvidence.downloadAction')}
          </Button>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiEvidence.integrityLimitNotice')}</Alert>
      {actionError && <Alert tone="error">{t(actionError)}</Alert>}
      {verifyResult && (
        <Alert tone={verifyResult.intact ? 'success' : 'error'}>
          {verifyResult.intact
            ? t('apiEvidence.verifyIntact')
            : t('apiEvidence.verifyMismatch')}
        </Alert>
      )}
      {browserSha && meta && (
        <Alert tone={browserSha === meta.digest ? 'success' : 'error'}>
          {t('apiEvidence.browserDigestNotice', {
            status: browserSha === meta.digest ? 'MATCH' : 'MISMATCH',
            digest: browserSha,
          })}
        </Alert>
      )}

      {loading && <LoadingSpinner />}
      {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

      <Card className="shell-panel stack">
        <dl className="conn-kv">
          <div><dt>{t('apiEvidence.colId')}</dt><dd className="conn-mono">{evidenceId}</dd></div>
          <div><dt>{t('apiEvidence.colKind')}</dt><dd>{meta?.kind ?? '—'}</dd></div>
          <div><dt>{t('apiEvidence.colSource')}</dt><dd className="conn-mono">{meta?.source ?? '—'}</dd></div>
          <div><dt>{t('apiEvidence.colSize')}</dt><dd>{meta ? `${meta.size} B` : '—'}</dd></div>
          <div><dt>{t('apiData.complaints.colCreated')}</dt><dd>{meta ? formatIstDateTime(meta.createdAt, i18n.language) : '—'}</dd></div>
        </dl>
        {meta && (
          <div className="stack">
            <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2>{t('apiEvidence.colDigest')}</h2>
              <Button tone="outline" onClick={() => void handleCopyDigest()}>
                {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                {copied ? t('apiData.indicators.copied') : t('apiEvidence.copyDigest')}
              </Button>
            </div>
            <p className="conn-mono" style={{ overflowWrap: 'anywhere' }}>{meta.digest}</p>
          </div>
        )}
      </Card>
    </div>
  )
}
