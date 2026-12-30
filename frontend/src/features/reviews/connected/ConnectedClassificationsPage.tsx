import { useState, type FormEvent } from 'react'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiProcessing } from '../../../services'
import {
  VERIFICATION_DECISIONS,
  type ClassificationRecord,
  type RedFlagVerdict,
  type VerificationDecision,
} from '../../../services/http/dto/processing'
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

const REVIEW_TABS = [
  { to: '/reviews', labelKey: 'dashSimple.actions.pendingReviews', exact: true },
  { to: '/reviews/history', labelKey: 'dashSimple.actions.reviewHistory' },
  { to: '/reviews/classifications', labelKey: 'v3.nav.classifications' },
]

const PAGE_SIZE = 25

export function ConnectedClassificationsPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const canVerify = officer?.role === 'administrator' || officer?.role === 'reviewer'

  const [statusFilter, setStatusFilter] = useState('')
  const [skip, setSkip] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [decision, setDecision] = useState<VerificationDecision>('accepted')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [remarks, setRemarks] = useState('')
  const [evidenceRefsText, setEvidenceRefsText] = useState('')
  const [flagName, setFlagName] = useState('')
  const [flagVerdict, setFlagVerdict] = useState<RedFlagVerdict>('confirmed')
  const [flagVerdicts, setFlagVerdicts] = useState<Record<string, RedFlagVerdict>>({})
  const [approveEnforcement, setApproveEnforcement] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const listQuery = useApiQuery(
    `cls-list:${statusFilter}:${skip}`,
    (signal) =>
      apiProcessing.listClassifications(
        { verificationStatus: statusFilter || undefined, skip, limit: PAGE_SIZE },
        signal,
      ),
  )

  const detailQuery = useApiQuery<ClassificationRecord>(
    `cls-detail:${selectedId ?? ''}`,
    (signal) => apiProcessing.getClassification(selectedId!, signal),
    Boolean(selectedId),
  )

  const taxonomyQuery = useApiQuery(
    'cls-taxonomy',
    (signal) => apiProcessing.listTaxonomy(signal),
    canVerify,
  )

  function addFlagVerdict() {
    const key = flagName.trim()
    if (!key) return
    setFlagVerdicts((prev) => ({ ...prev, [key]: flagVerdict }))
    setFlagName('')
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault()
    if (!selectedId || !canVerify || busy) return
    if (remarks.trim().length < 3) {
      setErr('v3.reviews.remarksRequired')
      return
    }
    setBusy(true)
    setMsg(null)
    setErr(null)
    try {
      const evidence_refs = evidenceRefsText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const res = await apiProcessing.verifyClassification(selectedId, {
        decision,
        selected_category: decision === 'modified' ? selectedCategory || null : null,
        remarks: remarks.trim(),
        evidence_refs,
        red_flag_verdicts: flagVerdicts,
        approve_enforcement_recommendation:
          (decision === 'accepted' || decision === 'modified') && approveEnforcement,
      })
      setMsg(
        t('v3.reviews.verificationSaved', {
          status: res.classification.verification_status.replace(/_/g, ' '),
          category: res.classification.final_category.replace(/_/g, ' '),
        }),
      )
      setRemarks('')
      setEvidenceRefsText('')
      setFlagVerdicts({})
      setApproveEnforcement(false)
      detailQuery.reload()
      listQuery.reload()
    } catch (cause) {
      const isForbidden =
        (cause instanceof ApiError && cause.status === 403) ||
        (cause instanceof ServiceError && cause.code === 'forbidden')
      const detail =
        cause instanceof ApiError
          ? cause.message
          : cause instanceof ServiceError && typeof cause.fields?.detail === 'string'
            ? cause.fields.detail
            : ''
      if (isForbidden && /independent/i.test(detail)) {
        setErr('v3.reviews.selfReviewBlocked')
      } else {
        setErr(apiErrorTranslationKey(cause))
      }
    } finally {
      setBusy(false)
    }
  }

  const detail = detailQuery.data

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.reviews.classificationsTitle')}
        description={t('v3.reviews.classificationsDescription')}
      >
        <Button tone="outline" disabled={listQuery.loading} onClick={listQuery.reload}>
          <RefreshCw size={16} aria-hidden="true" />
          {t('complaints.refresh')}
        </Button>
      </PageHeader>

      <Alert tone="info">{t('v3.reviews.independentRuleNotice')}</Alert>
      <SectionTabs items={REVIEW_TABS} />

      <Card className="shell-panel stack">
        <div className="field" style={{ maxWidth: '18rem' }}>
          <label htmlFor="cls-f-status">{t('v3.websiteIntel.colVerification')}</label>
          <select id="cls-f-status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setSkip(0) }}>
            <option value="">{t('apiInvestigations.allStatuses')}</option>
            <option value="pending">Pending</option>
            {VERIFICATION_DECISIONS.map((d) => <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>)}
          </select>
        </div>

        {listQuery.loading && <LoadingSpinner />}
        {listQuery.errorKey && <Alert tone="error">{t(listQuery.errorKey)}</Alert>}
        {listQuery.data && listQuery.data.items.length === 0 && (
          <Alert tone="info">{t('v3.reviews.emptyClassifications')}</Alert>
        )}
        {listQuery.data && listQuery.data.items.length > 0 && (
          <>
            <div className="table-wrap" role="region" aria-label={t('v3.reviews.classificationsTitle')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('v3.collection.colTarget')}</th>
                    <th scope="col">{t('v3.reviews.colAiCategory')}</th>
                    <th scope="col">{t('v3.reviews.colFinalCategory')}</th>
                    <th scope="col">{t('v3.websiteIntel.colVerification')}</th>
                    <th scope="col">{t('apiData.complaints.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {listQuery.data.items.map((row) => (
                    <tr key={row.id}>
                      <td className="conn-mono">{defangApiIndicator(row.target_url_or_handle)}</td>
                      <td>{row.ai_category.replace(/_/g, ' ')}</td>
                      <td>{row.final_category.replace(/_/g, ' ')}</td>
                      <td>{row.verification_status.replace(/_/g, ' ')}</td>
                      <td>
                        <Button tone={selectedId === row.id ? 'primary' : 'outline'} onClick={() => { setSelectedId(row.id); setSelectedCategory(row.final_category); setMsg(null); setErr(null) }}>
                          {t('apiData.complaints.viewDetails')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <small>{t('apiReviews.pageRange', { from: skip + 1, to: Math.min(skip + PAGE_SIZE, listQuery.data.total), total: listQuery.data.total })}</small>
              <div className="row" style={{ gap: '0.5rem' }}>
                <Button tone="outline" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>{t('apiReviews.previousPage')}</Button>
                <Button tone="outline" disabled={skip + PAGE_SIZE >= listQuery.data.total} onClick={() => setSkip(skip + PAGE_SIZE)}>{t('apiReviews.nextPage')}</Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {selectedId && detailQuery.loading && <LoadingSpinner />}
      {selectedId && detailQuery.errorKey && <Alert tone="error">{t(detailQuery.errorKey)}</Alert>}

      {detail && (
        <div className="conn-grid">
          <Card className="shell-panel stack">
            <h2>{t('v3.reviews.aiRecommendationHeading')}</h2>
            <dl className="conn-kv">
              <div style={{ gridColumn: '1 / -1' }}><dt>{t('v3.collection.colTarget')}</dt><dd className="conn-mono">{defangApiIndicator(detail.target_url_or_handle)}</dd></div>
              <div><dt>{t('v3.reviews.colAiCategory')}</dt><dd>{detail.ai_category.replace(/_/g, ' ')}</dd></div>
              <div><dt>{t('apiInvestigations.aiModeLabel')}</dt><dd>{detail.ai_mode}</dd></div>
              <div><dt>{t('v3.websiteIntel.colAiConfidence')}</dt><dd>{detail.ai_confidence !== null ? `${Math.round(detail.ai_confidence * 100)}% (${detail.ai_confidence_source})` : t('phase57.unreported')}</dd></div>
              <div><dt>{t('v3.reviews.createdBy')}</dt><dd>{detail.created_by ?? '—'}</dd></div>
            </dl>
            <p style={{ whiteSpace: 'pre-wrap' }}>{detail.ai_rationale}</p>
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('v3.reviews.officerDecisionHeading')}</h2>
            <dl className="conn-kv">
              <div><dt>{t('v3.reviews.colFinalCategory')}</dt><dd>{detail.final_category.replace(/_/g, ' ')}</dd></div>
              <div><dt>{t('v3.websiteIntel.colWebsiteType')}</dt><dd>{detail.final_website_type.replace(/_/g, ' ')}</dd></div>
              <div><dt>{t('v3.websiteIntel.colVerification')}</dt><dd>{detail.verification_status.replace(/_/g, ' ')}</dd></div>
              <div><dt>{t('v3.reviews.verifiedLabel')}</dt><dd>{detail.is_verified ? t('yes') : t('no')}</dd></div>
            </dl>

            {canVerify && (
              <form className="stack" onSubmit={(e) => void handleVerify(e)}>
                <div className="field">
                  <label htmlFor="ver-dec">{t('apiReviews.decisionLabel')}</label>
                  <select id="ver-dec" value={decision} onChange={(e) => setDecision(e.target.value as VerificationDecision)}>
                    {VERIFICATION_DECISIONS.map((d) => <option key={d} value={d}>{t('v3.reviews.decisions.' + d)}</option>)}
                  </select>
                </div>
                {decision === 'modified' && (
                  <div className="field">
                    <label htmlFor="ver-cat">{t('v3.reviews.selectCategory')}</label>
                    <select id="ver-cat" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} required>
                      <option value="">{t('v3.reviews.selectCategory')}</option>
                      {(taxonomyQuery.data ?? []).map((cat) => (
                        <option key={cat.code} value={cat.code}>{cat.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="ver-rem">{t('v3.websiteIntel.reviewerRemarksLabel')}</label>
                  <textarea id="ver-rem" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} minLength={3} maxLength={2000} required />
                </div>
                <div className="field">
                  <label htmlFor="ver-refs">{t('v3.reviews.evidenceRefsLabel')}</label>
                  <input id="ver-refs" value={evidenceRefsText} onChange={(e) => setEvidenceRefsText(e.target.value)} placeholder="Comma-separated evidence IDs" />
                </div>
                <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div className="field" style={{ flex: '1 1 10rem' }}>
                    <label htmlFor="ver-flag-key">{t('v3.reviews.flagNameLabel')}</label>
                    <input id="ver-flag-key" value={flagName} onChange={(e) => setFlagName(e.target.value)} placeholder="e.g. credential_form" />
                  </div>
                  <div className="field">
                    <label htmlFor="ver-flag-v">{t('v3.reviews.flagVerdictLabel')}</label>
                    <select id="ver-flag-v" value={flagVerdict} onChange={(e) => setFlagVerdict(e.target.value as RedFlagVerdict)}>
                      <option value="confirmed">Confirmed</option>
                      <option value="rejected">Rejected</option>
                      <option value="uncertain">Uncertain</option>
                    </select>
                  </div>
                  <Button type="button" tone="outline" onClick={addFlagVerdict}>{t('v3.reviews.addFlagVerdict')}</Button>
                </div>
                {Object.keys(flagVerdicts).length > 0 && (
                  <p>{Object.entries(flagVerdicts).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>
                )}
                {(decision === 'accepted' || decision === 'modified') && (
                  <label className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                    <input type="checkbox" checked={approveEnforcement} onChange={(e) => setApproveEnforcement(e.target.checked)} />
                    <span>{t('v3.reviews.approveEnforcementLabel')}</span>
                  </label>
                )}
                <Button type="submit" tone="primary" disabled={busy}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  {busy ? t('apiReviews.submitting') : t('v3.reviews.submitVerification')}
                </Button>
              </form>
            )}
            {msg && <Alert tone="success">{msg}</Alert>}
            {err && <Alert tone="error">{t(err)}</Alert>}
          </Card>

          {detail.review_history && detail.review_history.length > 0 && (
            <div style={{ gridColumn: '1 / -1' }}>
            <Card className="shell-panel stack">
              <h2>{t('v3.reviews.historyHeading')}</h2>
              <div className="table-wrap" role="region" aria-label={t('v3.reviews.historyHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('phase57.actor')}</th>
                      <th scope="col">{t('apiReviews.decisionLabel')}</th>
                      <th scope="col">{t('v3.reviews.colFinalCategory')}</th>
                      <th scope="col">{t('v3.websiteIntel.reviewerRemarksLabel')}</th>
                      <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.review_history.map((h) => (
                      <tr key={h.id}>
                        <td>{h.actor}</td>
                        <td>{h.decision.replace(/_/g, ' ')}</td>
                        <td>{h.selected_category?.replace(/_/g, ' ') ?? '—'}</td>
                        <td style={{ overflowWrap: 'anywhere' }}>{h.remarks}</td>
                        <td>{formatIstDateTime(h.created_at, i18n.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
