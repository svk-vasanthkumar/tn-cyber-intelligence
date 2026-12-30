import { Link, useSearchParams } from 'react-router-dom'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiEvidence, apiInvestigations } from '../../../services'
import { EVIDENCE_UPLOAD_KINDS, EVIDENCE_UPLOAD_LIMIT, type EvidenceUploadKind } from '../../../services/http/adapter'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

const KIND_LABELS: Record<string, string> = {
  synthetic_html: 'Webpage Snapshot (HTML)',
  authorized_screenshot: 'Screenshot',
  json: 'Structured Data (JSON)',
  domain_input: 'Domain Record',
  website: 'Website Findings',
  domain: 'Infrastructure Findings',
  payment: 'Payment Findings',
  risk: 'Risk Summary',
  results: 'Full Case Findings',
}

function humanizeKind(raw: string): string {
  return KIND_LABELS[raw] ?? raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const CASE_PAGE_SIZE = 25

export function ConnectedEvidenceListPage() {
  const { t, i18n } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramCaseId = searchParams.get('caseId') ?? ''
  const [casePage, setCasePage] = useState(0)
  const [manualId, setManualId] = useState('')

  const { data: invPage, loading: invLoading } = useApiQuery(
    `evidence-list-cases:${casePage}`,
    (signal) =>
      apiInvestigations.list({
        skip: casePage * CASE_PAGE_SIZE,
        limit: CASE_PAGE_SIZE,
        order: 'desc',
        signal,
      }),
  )

  const selectedCaseId = paramCaseId || (invPage?.items[0]?.id ?? '')
  const officer = useAuth((state) => state.officer)
  const mayUpload = officer?.role === 'administrator' || officer?.role === 'investigator'
  const { data: investigation } = useApiQuery(
    `evidence-upload-case:${selectedCaseId}`,
    (signal) => apiInvestigations.get(selectedCaseId, signal),
    mayUpload && Boolean(selectedCaseId),
  )

  const { data: items, loading, errorKey, reload } = useApiQuery(
    `evidence-manifest:${selectedCaseId}`,
    (signal) => apiEvidence.list(selectedCaseId, signal),
    Boolean(selectedCaseId),
  )

  const totalCasePages = invPage ? Math.max(1, Math.ceil(invPage.total / CASE_PAGE_SIZE)) : 1

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.evidence')}
        description={t('apiEvidence.listDescription')}
      >
        {selectedCaseId && (
          <Link
            className="btn outline"
            to={`/evidence/integrity?caseId=${encodeURIComponent(selectedCaseId)}`}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {t('apiEvidence.openIntegrity')}
          </Link>
        )}
      </PageHeader>

      {invLoading && <LoadingSpinner />}

      <Card className="shell-panel stack">
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field" style={{ flex: '1 1 20rem' }}>
            <label htmlFor="api-ev-case">{t('apiInvestigations.selectInvestigation')}</label>
            <select
              id="api-ev-case"
              value={selectedCaseId}
              onChange={(e) => {
                if (e.target.value) setSearchParams({ caseId: e.target.value })
              }}
            >
              {(!invPage || invPage.items.length === 0) && (
                <option value="">{t('apiInvestigations.emptyState')}</option>
              )}
              {invPage?.items.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  Case {inv.id.slice(0, 8)} — Complaint #{inv.complaintId} ({t('apiInvestigations.statuses.' + inv.status)})
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ flex: '0 1 14rem' }}>
            <label htmlFor="api-ev-lookup">{t('evSimple.jumpById')}</label>
            <input
              id="api-ev-lookup"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder={t('evSimple.caseIdPlaceholder')}
            />
          </div>
          <Button
            tone="outline"
            disabled={!manualId.trim()}
            onClick={() => {
              setSearchParams({ caseId: manualId.trim() })
              setManualId('')
            }}
          >
            {t('evSimple.openCase')}
          </Button>
        </div>

        {invPage && invPage.total > CASE_PAGE_SIZE && (
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <small>
              {t('apiData.pagination', {
                page: casePage + 1,
                totalPages: totalCasePages,
                total: invPage.total,
              })}
            </small>
            <div className="row" style={{ gap: '0.4rem' }}>
              <Button tone="outline" disabled={casePage === 0} onClick={() => setCasePage((p) => Math.max(0, p - 1))}>
                {t('previous')}
              </Button>
              <Button tone="outline" disabled={casePage + 1 >= totalCasePages} onClick={() => setCasePage((p) => p + 1)}>
                {t('next')}
              </Button>
            </div>
          </div>
        )}

        {mayUpload && investigation?.id === selectedCaseId && (
          <EvidenceUpload
            key={`${officer?.id}:${selectedCaseId}`}
            uid={selectedCaseId}
            status={investigation.status}
            review={investigation.reviewStatus}
            refresh={reload}
          />
        )}
      </Card>

      <Card className="shell-panel stack">
        <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>{t('evSimple.savedEvidenceHeading')}</h2>
          {items && <small>{t('evSimple.itemCount', { count: items.length })}</small>}
        </div>
        {loading && <LoadingSpinner />}
        {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {!loading && !errorKey && items && items.length === 0 && (
          <Alert tone="info">{t('apiEvidence.emptyState')}</Alert>
        )}

        {!loading && !errorKey && items && items.length > 0 && (
          <div className="table-wrap" role="region" aria-label={t('shell.evidence')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiEvidence.colKind')}</th>
                  <th scope="col">{t('apiEvidence.colSource')}</th>
                  <th scope="col">{t('apiEvidence.colSize')}</th>
                  <th scope="col">{t('apiData.complaints.colCreated')}</th>
                  <th scope="col">{t('apiData.complaints.colAction')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id}>
                    <td>
                      <Link to={`/evidence/${ev.id}?caseId=${encodeURIComponent(ev.caseId)}`}>
                        {humanizeKind(ev.kind)}
                      </Link>
                    </td>
                    <td style={{ maxWidth: '18rem', overflowWrap: 'anywhere', whiteSpace: 'normal' }}>{ev.source}</td>
                    <td>{ev.size} B</td>
                    <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
                    <td>
                      <Link className="btn outline" to={`/evidence/${ev.id}?caseId=${encodeURIComponent(ev.caseId)}`}>
                        {t('apiData.complaints.viewDetails')}
                      </Link>
                    </td>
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

function EvidenceUpload({
  uid,
  status,
  review,
  refresh,
}: {
  uid: string
  status: string
  review: string
  refresh: () => void
}) {
  const { t } = useTranslation()
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [digest, setDigest] = useState('')
  const [artifactId, setArtifactId] = useState('')
  const eligible = review === 'pending' && ['completed', 'partial'].includes(status)
  useEffect(() => () => active.current?.abort(), [])

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!eligible || active.current) return
    const form = event.currentTarget
    const values = new FormData(form)
    const file = values.get('file')
    const source = String(values.get('source') ?? '').trim()
    const kind = values.get('kind') as EvidenceUploadKind
    setArtifactId('')
    setDigest('')
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > EVIDENCE_UPLOAD_LIMIT ||
      /[\\/:]/.test(file.name) ||
      [...file.name].some((character) => character.charCodeAt(0) < 32) ||
      !source
    ) {
      setMessage('invalid')
      return
    }
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setMessage('uploading')
    let persisted = false
    try {
      const bytes = await file.arrayBuffer()
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      const expected = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
      if (request.signal.aborted) throw new Error('cancelled')
      setDigest(expected)
      const artifact = await apiEvidence.upload(uid, kind, source, new Blob([bytes]), request.signal)
      if (request.signal.aborted) throw new Error('cancelled')
      persisted = true
      setArtifactId(artifact.id)
      setDigest(artifact.digest)
      form.reset()
      const check = await apiEvidence.verify(artifact.id, request.signal)
      setMessage(check.intact && artifact.digest === expected ? 'verified' : 'mismatch')
    } catch {
      setMessage(persisted ? 'unverified' : 'uncertain')
    } finally {
      active.current = null
      setBusy(false)
      refresh()
      const confirmation = form.elements.namedItem('confirmation')
      if (confirmation instanceof HTMLInputElement) confirmation.checked = false
    }
  }

  return (
    <section className="stack" style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--rule)' }}>
      <h2>{t('evidenceUpload.title')}</h2>
      <p><small>{t('evidenceUpload.lifecycle', { status, review })}</small></p>
      {eligible ? (
        <form className="stack" onSubmit={upload}>
          <p><small>{t('evidenceUpload.notice')}</small></p>
          <fieldset className="stack" disabled={busy} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">{t('evidenceUpload.title')}</legend>
            <div className="row" style={{ gap: '0.9rem', flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 16rem' }}>
                {t('evidenceUpload.file')}
                <input type="file" name="file" required />
              </label>
              <label className="field" style={{ flex: '1 1 12rem' }}>
                {t('apiEvidence.colKind')}
                <select name="kind">
                  {EVIDENCE_UPLOAD_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{humanizeKind(kind)}</option>
                  ))}
                </select>
              </label>
              <label className="field" style={{ flex: '1 1 16rem' }}>
                {t('apiEvidence.colSource')}
                <input name="source" maxLength={250} required />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" name="confirmation" required />
              <span>{t('evidenceUpload.confirm')}</span>
            </label>
            <div className="row" style={{ gap: '0.5rem' }}>
              <button className="btn primary" type="submit">
                {t('evidenceUpload.title')}
              </button>
              {busy && (
                <button className="btn outline" type="button" onClick={() => active.current?.abort()}>
                  {t('evidenceUpload.cancel')}
                </button>
              )}
            </div>
          </fieldset>
        </form>
      ) : (
        <Alert tone="info">{t('evidenceUpload.locked')}</Alert>
      )}
      {message && <Alert tone={message === 'verified' ? 'success' : 'info'}>{t(`evidenceUpload.${message}`)}</Alert>}
      {digest && (
        <p style={{ overflowWrap: 'anywhere' }}>
          <small>SHA-256: <code className="conn-mono">{digest}</code></small>
        </p>
      )}
      {artifactId && (
        <Link to={`/evidence/${artifactId}?caseId=${encodeURIComponent(uid)}`}>
          {t('apiData.complaints.viewDetails')}
        </Link>
      )}
    </section>
  )
}
