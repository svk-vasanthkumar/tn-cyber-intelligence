import { useState, type FormEvent } from 'react'
import { Download, FileText, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiProcessing } from '../../../services'
import { triggerBlobDownload } from '../../../services/http/v3Services'
import type { DraftNotice } from '../../../services/http/dto/processing'
import { ApiError } from '../../../services/http/errors'
import { ServiceError } from '../../../services/contracts/service'
import { defangApiIndicator } from '../../../services/http/mappers/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const REPORT_TABS = [
  { to: '/reports', labelKey: 'shell.reports', exact: true },
  { to: '/notices', labelKey: 'v3.nav.notices' },
]

const PAGE_SIZE = 25

export function ConnectedNoticesPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const role = officer?.role ?? 'analyst'
  const canDraft = role === 'administrator' || role === 'investigator' || role === 'reviewer'

  const [skip, setSkip] = useState(0)
  const [clsSkip, setClsSkip] = useState(0)
  const [manualClsId, setManualClsId] = useState('')
  const [clsId, setClsId] = useState('')
  const [tplCode, setTplCode] = useState('')
  const [remarks, setRemarks] = useState('')
  const [evidenceRefs, setEvidenceRefs] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [preview, setPreview] = useState<DraftNotice | null>(null)
  const [dlErr, setDlErr] = useState<string | null>(null)

  const noticesQuery = useApiQuery(
    `notices:${skip}`,
    (signal) => apiProcessing.listNotices({ skip, limit: PAGE_SIZE }, signal),
  )
  const templatesQuery = useApiQuery(
    'notice-templates',
    (signal) => apiProcessing.listNoticeTemplates(signal),
    canDraft,
  )
  const verifiedQuery = useApiQuery(
    `verified-cls-for-notices:${clsSkip}`,
    (signal) => apiProcessing.listClassifications({ skip: clsSkip, limit: PAGE_SIZE }, signal),
    canDraft,
  )

  const eligibleClassifications = (verifiedQuery.data?.items ?? []).filter(
    (c) => c.is_verified && c.final_category !== 'benign_legitimate',
  )
  const templates = templatesQuery.data ?? []
  const effectiveTpl = tplCode || templates[0]?.code || ''

  async function handleDraft(e: FormEvent) {
    e.preventDefault()
    if (!clsId || !effectiveTpl || busy) return
    setBusy(true)
    setMsg(null)
    setErr(null)
    try {
      const created = await apiProcessing.createDraftNotice({
        classification_id: clsId,
        template_code: effectiveTpl,
        reviewer_remarks: remarks.trim() || null,
        evidence_refs: evidenceRefs.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean),
      })
      setMsg(t('v3.notices.createdSummary', { ref: created.draft_ref }))
      setPreview(created)
      setRemarks('')
      setEvidenceRefs('')
      noticesQuery.reload()
    } catch (cause) {
      if (
        (cause instanceof ApiError && cause.status === 409) ||
        (cause instanceof ServiceError && cause.code === 'conflict')
      ) {
        setErr('v3.notices.unverifiedBlocked')
      } else {
        setErr(apiErrorTranslationKey(cause))
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleDownload(notice: DraftNotice, format: 'docx' | 'pdf') {
    setDlErr(null)
    try {
      const blob =
        format === 'docx'
          ? await apiProcessing.downloadNoticeDocx(notice.id)
          : await apiProcessing.downloadNoticePdf(notice.id)
      triggerBlobDownload(blob, `${notice.draft_ref}.${format}`)
    } catch (cause) {
      setDlErr(apiErrorTranslationKey(cause))
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.notices.title')}
        description={t('v3.notices.description')}
      >
        <Button tone="outline" disabled={noticesQuery.loading} onClick={noticesQuery.reload}>
          <RefreshCw size={16} aria-hidden="true" />
          {t('complaints.refresh')}
        </Button>
      </PageHeader>

      <Alert tone="warning">{t('v3.notices.legalDisclaimer')}</Alert>
      <SectionTabs items={REPORT_TABS} />

      {canDraft && (
        <Card className="shell-panel stack">
          <h2>{t('v3.notices.createHeading')}</h2>
          {eligibleClassifications.length === 0 && !clsId ? (
            <Alert tone="info">{t('v3.notices.noEligibleVerified')}</Alert>
          ) : (
            <form className="stack" onSubmit={(e) => void handleDraft(e)}>
              <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
                <div className="field" style={{ flex: '1 1 18rem' }}>
                  <label htmlFor="nt-cls">{t('v3.notices.selectVerified')}</label>
                  <select id="nt-cls" value={clsId} onChange={(e) => setClsId(e.target.value)} required>
                    <option value="">{t('v3.notices.chooseClassification')}</option>
                    {clsId && !eligibleClassifications.some((c) => c.id === clsId) && (
                      <option value={clsId}>{clsId}</option>
                    )}
                    {eligibleClassifications.map((c) => (
                      <option key={c.id} value={c.id}>
                        {defangApiIndicator(c.target_url_or_handle)} — {c.final_category.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ flex: '0 1 14rem' }}>
                  <label htmlFor="nt-cls-id">{t('noticesExtra.pasteId')}</label>
                  <input
                    id="nt-cls-id"
                    value={manualClsId}
                    onChange={(e) => setManualClsId(e.target.value)}
                    placeholder={t('noticesExtra.idPlaceholder')}
                  />
                </div>
                <Button
                  type="button"
                  tone="outline"
                  disabled={!manualClsId.trim()}
                  onClick={() => {
                    setClsId(manualClsId.trim())
                    setManualClsId('')
                  }}
                >
                  {t('noticesExtra.useId')}
                </Button>
                <div className="field" style={{ flex: '1 1 16rem' }}>
                  <label htmlFor="nt-tpl">{t('v3.notices.selectTemplate')}</label>
                  <select id="nt-tpl" value={effectiveTpl} onChange={(e) => setTplCode(e.target.value)} required>
                    {templates.map((tpl) => (
                      <option key={tpl.code} value={tpl.code}>{tpl.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              {verifiedQuery.data && verifiedQuery.data.total > PAGE_SIZE && (
                <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <small>{t('apiReviews.pageRange', { from: clsSkip + 1, to: Math.min(clsSkip + PAGE_SIZE, verifiedQuery.data.total), total: verifiedQuery.data.total })}</small>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <Button type="button" tone="outline" disabled={clsSkip === 0} onClick={() => setClsSkip(Math.max(0, clsSkip - PAGE_SIZE))}>{t('previous')}</Button>
                    <Button type="button" tone="outline" disabled={clsSkip + PAGE_SIZE >= verifiedQuery.data.total} onClick={() => setClsSkip(clsSkip + PAGE_SIZE)}>{t('next')}</Button>
                  </div>
                </div>
              )}
              <div className="field">
                <label htmlFor="nt-rem">{t('v3.websiteIntel.reviewerRemarksLabel')}</label>
                <textarea id="nt-rem" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={2000} />
              </div>
              <div className="field">
                <label htmlFor="nt-ev">{t('v3.reviews.evidenceRefsLabel')}</label>
                <input id="nt-ev" value={evidenceRefs} onChange={(e) => setEvidenceRefs(e.target.value)} placeholder="Comma-separated evidence IDs" />
              </div>
              <div>
                <Button type="submit" tone="primary" disabled={busy}>
                  <FileText size={16} aria-hidden="true" />
                  {busy ? t('phase57.loading') : t('v3.notices.generateDraftAction')}
                </Button>
              </div>
            </form>
          )}
          {msg && <Alert tone="success">{msg}</Alert>}
          {err && <Alert tone="error">{t(err)}</Alert>}
        </Card>
      )}

      {dlErr && <Alert tone="error">{t(dlErr)}</Alert>}

      <Card className="shell-panel stack">
        <h2>{t('v3.notices.historyHeading')}</h2>
        {noticesQuery.loading && <LoadingSpinner />}
        {noticesQuery.errorKey && <Alert tone="error">{t(noticesQuery.errorKey)}</Alert>}
        {noticesQuery.data && noticesQuery.data.items.length === 0 && (
          <Alert tone="info">{t('v3.notices.emptyNotices')}</Alert>
        )}
        {noticesQuery.data && noticesQuery.data.items.length > 0 && (
          <>
            <div className="table-wrap" role="region" aria-label={t('v3.notices.historyHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('v3.notices.colRef')}</th>
                    <th scope="col">{t('v3.collection.colTarget')}</th>
                    <th scope="col">{t('v3.notices.colCategory')}</th>
                    <th scope="col">{t('apiInvestigations.colStatus')}</th>
                    <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    <th scope="col">{t('apiData.complaints.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {noticesQuery.data.items.map((n) => (
                    <tr key={n.id}>
                      <td className="conn-mono">{n.draft_ref}</td>
                      <td className="conn-mono">{defangApiIndicator(n.target_url_or_handle)}</td>
                      <td>{n.approved_category.replace(/_/g, ' ')}</td>
                      <td>{n.status}</td>
                      <td>{formatIstDateTime(n.created_at, i18n.language)}</td>
                      <td>
                        <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                          <Button tone="outline" onClick={() => setPreview(n)}>{t('apiData.complaints.viewDetails')}</Button>
                          <Button tone="outline" onClick={() => void handleDownload(n, 'docx')}>
                            <Download size={14} aria-hidden="true" />
                            DOCX
                          </Button>
                          <Button tone="outline" onClick={() => void handleDownload(n, 'pdf')}>
                            <Download size={14} aria-hidden="true" />
                            PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <small>{t('apiReviews.pageRange', { from: skip + 1, to: Math.min(skip + PAGE_SIZE, noticesQuery.data.total), total: noticesQuery.data.total })}</small>
              <div className="row" style={{ gap: '0.5rem' }}>
                <Button tone="outline" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>{t('apiReviews.previousPage')}</Button>
                <Button tone="outline" disabled={skip + PAGE_SIZE >= noticesQuery.data.total} onClick={() => setSkip(skip + PAGE_SIZE)}>{t('apiReviews.nextPage')}</Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {preview && (
        <Card className="shell-panel stack">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 className="conn-mono">{preview.draft_ref}</h2>
            <Button tone="outline" onClick={() => setPreview(null)}>{t('cancel')}</Button>
          </div>
          <Alert tone="warning">{t('v3.notices.legalDisclaimer')}</Alert>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{preview.rendered_text}</p>
        </Card>
      )}
    </div>
  )
}
