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
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedEvidenceListPage() {
  const { t, i18n } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramCaseId = searchParams.get('caseId') ?? ''

  const { data: invPage, loading: invLoading } = useApiQuery(
    'evidence-list-cases',
    (signal) => apiInvestigations.list({ skip: 0, limit: 50, order: 'desc', signal }),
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

      <Alert tone="info">{t('apiEvidence.storageNotice')}</Alert>
      {invLoading && <LoadingSpinner />}

      <Card className="shell-panel stack">
        <div className="field">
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
                {inv.id.slice(0, 12)}… — #{inv.complaintId} ({inv.status})
              </option>
            ))}
          </select>
        </div>

        {mayUpload && investigation?.id === selectedCaseId && (
          <EvidenceUpload
            key={`${officer?.id}:${selectedCaseId}`}
            uid={selectedCaseId}
            status={investigation.status}
            review={investigation.reviewStatus}
            refresh={reload}

          />
        )}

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
                  <th scope="col">{t('apiEvidence.colId')}</th>
                  <th scope="col">{t('apiEvidence.colKind')}</th>
                  <th scope="col">{t('apiEvidence.colSource')}</th>
                  <th scope="col">{t('apiEvidence.colSize')}</th>
                  <th scope="col">{t('apiEvidence.colDigest')}</th>
                  <th scope="col">{t('apiData.complaints.colCreated')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id}>
                    <td className="conn-mono">
                      <Link to={`/evidence/${ev.id}?caseId=${encodeURIComponent(ev.caseId)}`}>
                        {ev.id.slice(0, 12)}…
                      </Link>
                    </td>
                    <td>{ev.kind}</td>
                    <td className="conn-mono">{ev.source}</td>
                    <td>{ev.size} B</td>
                    <td className="conn-mono">{ev.digest.slice(0, 16)}…</td>
                    <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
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

function EvidenceUpload({ uid, status, review, refresh }: {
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
    if (!(file instanceof File) || !file.size || file.size > EVIDENCE_UPLOAD_LIMIT
        || /[\\/:]/.test(file.name) || [...file.name].some((character) => character.charCodeAt(0) < 32) || !source) {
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
    <section className="stack">
      <h2>{t('evidenceUpload.title')}</h2>
      <p>{t('evidenceUpload.lifecycle', { status, review })}</p>
      {eligible ? (
        <form className="stack" onSubmit={upload}>
          <p>{t('evidenceUpload.notice')}</p>
          <fieldset className="stack" disabled={busy}>
            <legend>{t('evidenceUpload.title')}</legend>
            <label className="field">{t('evidenceUpload.file')}<input type="file" name="file" required /></label>
            <label className="field">{t('apiEvidence.colKind')}
              <select name="kind">{EVIDENCE_UPLOAD_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select>
            </label>
            <label className="field">{t('apiEvidence.colSource')}<input name="source" maxLength={250} required /></label>
            <label><input type="checkbox" name="confirmation" required /> {t('evidenceUpload.confirm')}</label>
            <button className="btn primary" type="submit">{t('evidenceUpload.title')}</button>
          </fieldset>
          {busy && <button className="btn outline" type="button" onClick={() => active.current?.abort()}>{t('evidenceUpload.cancel')}</button>}
        </form>
      ) : <p>{t('evidenceUpload.locked')}</p>}
      {message && <p role="status">{t(`evidenceUpload.${message}`)}</p>}
      {digest && <p style={{ overflowWrap: 'anywhere' }}>SHA-256 <code>{digest}</code></p>}
      {artifactId && <Link to={`/evidence/${artifactId}?caseId=${encodeURIComponent(uid)}`}>{t('apiEvidence.colId')} {artifactId}</Link>}
    </section>
  )
}
