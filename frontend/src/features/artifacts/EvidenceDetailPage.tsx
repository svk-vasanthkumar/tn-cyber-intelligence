import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Copy, Download, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { EvidenceDetailView } from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { Button } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  ErrorState,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { Toast } from '../../components/ui/Overlays'
import {
  formatIstDateTime,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import '../../styles/artifacts.css'

export function EvidenceDetailPage() {
  const { evidenceId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [data, setData] = useState<EvidenceDetailView | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void services.evidence.detail(evidenceId).then(
      (res) => {
        if (cancelled) return
        setData(res)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setData(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [evidenceId, revision])

  async function handleVerify() {
    if (!officer || !data || busy) return
    setBusy(true)
    setNotice(null)
    try {
      const result = await services.evidence.verify(data.item.record.id, {
        officerId: officer.id,
      })
      if (result.payloadMissing) {
        setNotice({ tone: 'warning', text: t('evidenceRepo.actions.payloadMissing') })
      } else if (result.intact) {
        setNotice({ tone: 'success', text: t('evidenceRepo.actions.verifyMatch') })
      } else {
        setNotice({ tone: 'error', text: t('evidenceRepo.actions.verifyMismatch') })
      }
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof ServiceError ? t(err.translationKey) : t('failed'),
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleDownload() {
    if (!data || busy) return
    setBusy(true)
    try {
      const blob = await services.evidence.download(data.item.record.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = data.downloadFileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch {
      setNotice({ tone: 'error', text: t('evidenceRepo.actions.downloadBlocked') })
    } finally {
      setBusy(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="evd-root">
        <Card className="evd-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="evd-root">
        <Card className="evd-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>{error ? t(error.translationKey) : t('mock.errors.not_found')}</p>
            <Link className="btn primary" to="/evidence">
              {t('evidenceRepo.backToRepository')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const r = data.item.record

  return (
    <div className="evd-root">
      <div className="evd-header">
        <PageHeader
          title={r.id}
          description={`${r.fileName ?? r.sourceReference} · ${r.investigationId}`}
        />
        <div className="evd-header-actions">
          <Link className="btn outline" to="/evidence">
            <ArrowLeft aria-hidden="true" />
            {t('evidenceRepo.backToRepository')}
          </Link>
          <Button tone="primary" disabled={busy} onClick={() => void handleVerify()}>
            <ShieldCheck aria-hidden="true" />
            {t('evidenceRepo.actions.verify')}
          </Button>
          <Button
            tone="outline"
            disabled={busy || !data.downloadAllowed}
            onClick={() => void handleDownload()}
          >
            <Download aria-hidden="true" />
            {t('evidenceRepo.actions.download')}
          </Button>
        </div>
      </div>

      <Alert tone="info">{t('evidenceRepo.prototypeBanner')}</Alert>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <Card className="evd-panel">
        <div className="evd-panel-head">
          <h2>{t('evidenceRepo.detailTitle')}</h2>
          <span
            className="evd-badge"
            style={{ ['--tone' as string]: statusTone(r.integrity) }}
          >
            {statusLabel(r.integrity, t)}
          </span>
        </div>

        <dl className="evd-meta-grid">
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.fileName')}</dt>
            <dd className="evd-mono">{data.downloadFileName}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.artifactType')}</dt>
            <dd className="evd-mono">{r.artifactType ?? 'legacy'}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.sourceAgent')}</dt>
            <dd className="evd-mono">{r.sourceAgent ?? 'legacy'}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.mimeType')}</dt>
            <dd className="evd-mono">{r.contentType}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.bytes')}</dt>
            <dd>{r.bytes}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.collectedAt')}</dt>
            <dd>{formatIstDateTime(r.collectedAt, i18n.language)}</dd>
          </div>
          <div className="evd-meta-item">
            <dt>{t('evidenceRepo.metadata.lastVerified')}</dt>
            <dd>
              {r.lastVerifiedAt
                ? formatIstDateTime(r.lastVerifiedAt, i18n.language)
                : '—'}
            </dd>
          </div>
          <div className="evd-meta-item">
            <dt>Investigation</dt>
            <dd className="evd-mono">
              <Link to={`/investigations/${encodeURIComponent(r.investigationId)}`}>
                {r.investigationId}
              </Link>
            </dd>
          </div>
        </dl>

        <div className="stack">
          <div className="evd-panel-head">
            <h3>{t('evidenceRepo.metadata.originalHash')}</h3>
            <Button
              tone="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(r.sha256)
                setToast(t('evidenceRepo.actions.copiedHash'))
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {t('evidenceRepo.actions.copyHash')}
            </Button>
          </div>
          <div className="evd-hash">{r.sha256}</div>
        </div>

        {r.lastComputedSha256 && (
          <div className="stack">
            <h3>{t('evidenceRepo.metadata.computedHash')}</h3>
            <div className="evd-hash">{r.lastComputedSha256}</div>
          </div>
        )}
      </Card>

      <Card className="evd-panel">
        <h2>{t('evidenceRepo.previewTitle')}</h2>
        {data.contentText === null ? (
          <Alert tone="warning">{t('evidenceRepo.payloadMissing')}</Alert>
        ) : (
          <>
            {data.contentTruncated && (
              <Alert tone="info">{t('evidenceRepo.truncatedNotice')}</Alert>
            )}
            <pre
              className="evd-code-block"
              tabIndex={0}
              aria-label={t('evidenceRepo.previewTitle')}
            >
              <code>{data.contentText}</code>
            </pre>
          </>
        )}
      </Card>

      {data.activity.length > 0 && (
        <Card className="evd-panel">
          <h2>{t('evidenceRepo.activityTitle')}</h2>
          <div
            className="table-wrap"
            role="region"
            aria-label={t('evidenceRepo.activityTitle')}
            tabIndex={0}
          >
            <table className="evd-table">
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Time (IST)</th>
                </tr>
              </thead>
              <tbody>
                {data.activity.map((ev) => (
                  <tr key={ev.id}>
                    <td className="evd-mono">{ev.action}</td>
                    <td>{ev.outcome}</td>
                    <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
