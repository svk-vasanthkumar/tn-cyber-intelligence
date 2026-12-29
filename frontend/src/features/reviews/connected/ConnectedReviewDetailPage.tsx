import { useCallback, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, FileText, RefreshCw, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  apiEvidence,
  apiInvestigationResults,
  apiInvestigations,
  apiReviews,
} from '../../../services'
import { ApiError } from '../../../services/http/errors'
import { ServiceError } from '../../../services/contracts/service'
import {
  canDecideApiReview,
  isReviewableInvestigation,
  REVIEW_COMMENT_MAX,
  REVIEW_COMMENT_MIN,
  REVIEW_FINDINGS_MAX,
  type ApiReviewVerdict,
  type BackendReviewDecision,
} from '../../../services/http/mappers/reviews'
import { isReportEligibleStatus } from '../../../services/http/mappers/reports'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

type ItemVerifyState = 'intact' | 'mismatch' | 'error'

function reviewTone(status: string): string {
  switch (status) {
    case 'approved':
      return 'var(--success)'
    case 'returned':
    case 'pending':
      return 'var(--warning)'
    default:
      return 'var(--muted)'
  }
}

export function ConnectedReviewDetailPage() {
  const { t, i18n } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()
  const officer = useAuth((s) => s.officer)
  const canDecideRole = canDecideApiReview(officer?.role)

  const {
    data: bundle,
    loading,
    errorKey,
    reload,
  } = useApiQuery(
    `api-review-detail:${uid}`,
    async (signal) => {
      const investigation = await apiInvestigations.get(uid, signal)
      const [results, evidence] = await Promise.all([
        isReportEligibleStatus(investigation.status)
          ? apiInvestigationResults.get(uid, signal).catch(() => null)
          : Promise.resolve(null),
        apiEvidence.list(uid, signal).catch(() => []),
      ])
      return { investigation, results, evidence }
    },
    Boolean(uid),
  )

  const [verifyStates, setVerifyStates] = useState<Record<string, ItemVerifyState>>({})
  const [verifying, setVerifying] = useState(false)

  // Local session-only confirmation checklist (never persisted, never submitted).
  const [checkedSummary, setCheckedSummary] = useState(false)
  const [checkedRisk, setCheckedRisk] = useState(false)
  const [checkedEvidence, setCheckedEvidence] = useState(false)

  const [decision, setDecision] = useState<BackendReviewDecision>('approved')
  const [comment, setComment] = useState('')
  const [findings, setFindings] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitErrorKey, setSubmitErrorKey] = useState<string | null>(null)
  const [submitConflictDetail, setSubmitConflictDetail] = useState<string | null>(null)
  const [submitUncertain, setSubmitUncertain] = useState(false)
  const [verdict, setVerdict] = useState<ApiReviewVerdict | null>(null)

  const investigation = bundle?.investigation ?? null
  const evidenceItems = useMemo(() => bundle?.evidence ?? [], [bundle?.evidence])
  const canReviewNow =
    canDecideRole &&
    investigation !== null &&
    isReviewableInvestigation(investigation) &&
    verdict === null

  const verifyAllSequential = useCallback(async () => {
    if (verifying || evidenceItems.length === 0) return
    setVerifying(true)
    const next: Record<string, ItemVerifyState> = {}
    try {
      for (const item of evidenceItems) {
        try {
          const res = await apiEvidence.verify(item.id)
          next[item.id] = res.intact ? 'intact' : 'mismatch'
        } catch {
          next[item.id] = 'error'
        }
        setVerifyStates({ ...next })
      }
    } finally {
      setVerifying(false)
    }
  }, [verifying, evidenceItems])

  const intactCount = evidenceItems.filter((e) => verifyStates[e.id] === 'intact').length
  const mismatchCount = evidenceItems.filter((e) => verifyStates[e.id] === 'mismatch').length
  const errorCount = evidenceItems.filter((e) => verifyStates[e.id] === 'error').length
  const allChecked = checkedSummary && checkedRisk && checkedEvidence

  const handleOpenConfirm = () => {
    setValidationError(null)
    setSubmitErrorKey(null)
    setSubmitConflictDetail(null)
    setSubmitUncertain(false)
    const trimmed = comment.trim()
    if (trimmed.length < REVIEW_COMMENT_MIN || trimmed.length > REVIEW_COMMENT_MAX) {
      setValidationError(
        t('apiReviews.commentLengthError', {
          min: REVIEW_COMMENT_MIN,
          max: REVIEW_COMMENT_MAX,
        }),
      )
      return
    }
    if (findings.trim().length > REVIEW_FINDINGS_MAX) {
      setValidationError(
        t('apiReviews.findingsLengthError', { max: REVIEW_FINDINGS_MAX }),
      )
      return
    }
    if (decision === 'approved' && !allChecked) {
      setValidationError(t('apiReviews.checklistRequiredForApproval'))
      return
    }
    setConfirmOpen(true)
  }

  const handleSubmit = useCallback(async () => {
    if (!uid || !canDecideRole || submitting) return
    setSubmitting(true)
    setSubmitErrorKey(null)
    setSubmitConflictDetail(null)
    setSubmitUncertain(false)
    try {
      const saved = await apiReviews.decide(uid, {
        decision,
        comment,
        findings: findings.trim() ? findings : null,
      })
      setVerdict(saved)
      setConfirmOpen(false)
      reload()
    } catch (err) {
      setConfirmOpen(false)
      if (err instanceof ServiceError && err.code === 'timeout') {
        setSubmitUncertain(true)
      } else if (err instanceof ServiceError && err.code === 'conflict') {
        setSubmitErrorKey('apiReviews.conflictError')
        const detail =
          err.fields && typeof err.fields.detail === 'string'
            ? err.fields.detail
            : null
        setSubmitConflictDetail(detail)
      } else if (
        (err instanceof ApiError && err.status === 403) ||
        (err instanceof ServiceError && err.code === 'forbidden')
      ) {
        const detail =
          err instanceof ApiError
            ? err.message
            : err instanceof ServiceError && typeof err.fields?.detail === 'string'
              ? err.fields.detail
              : ''
        setSubmitErrorKey(
          /independent/i.test(detail)
            ? 'v3.reviews.selfReviewBlocked'
            : apiErrorTranslationKey(err),
        )
      } else {
        setSubmitErrorKey(apiErrorTranslationKey(err))
      }
    } finally {
      setSubmitting(false)
    }
  }, [uid, canDecideRole, submitting, decision, comment, findings, reload])

  return (
    <div className="stack">
      <PageHeader
        title={t('apiReviews.detailTitle')}
        description={t('apiReviews.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/reviews">
            {t('apiReviews.backToQueue')}
          </Link>
          {uid && (
            <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}`}>
              {t('apiReviews.openInvestigation')}
            </Link>
          )}
          {investigation && isReportEligibleStatus(investigation.status) && (
            <Link className="btn outline" to={`/reports/${encodeURIComponent(uid)}`}>
              <FileText size={16} aria-hidden="true" />
              {t('apiReports.openReport')}
            </Link>
          )}
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiReviews.governanceDisclosure')}</Alert>

      {loading && <LoadingSpinner />}
      {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

      {verdict && (
        <Alert tone="success">
          <div className="stack">
            <strong>
              {t('apiReviews.verdictSaved', {
                decision: verdict.decision,
                actor: verdict.actor,
              })}
            </strong>
            <span>
              {formatIstDateTime(verdict.createdAt, i18n.language)} —{' '}
              {t('apiReviews.classificationNowReviewed')}
            </span>
          </div>
        </Alert>
      )}

      {submitUncertain && (
        <Alert tone="warning">{t('apiReviews.timeoutUncertainNotice')}</Alert>
      )}
      {submitErrorKey && (
        <Alert tone="error">
          {t(submitErrorKey)}
          {submitConflictDetail ? ` (${submitConflictDetail})` : ''}
        </Alert>
      )}

      {!loading && !errorKey && investigation && (
        <>
          <Card className="shell-panel stack">
            <h2>{t('apiReviews.caseSummaryHeading')}</h2>
            <dl className="conn-kv">
              <div style={{ gridColumn: 'span 2' }}>
                <dt>{t('apiInvestigations.colUid')}</dt>
                <dd className="conn-mono">{investigation.id}</dd>
              </div>
              <div>
                <dt>{t('apiData.indicators.colComplaint')}</dt>
                <dd>
                  <Link to={`/complaints/${investigation.complaintId}`}>
                    #{investigation.complaintId}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.colStatus')}</dt>
                <dd>{t('apiInvestigations.statuses.' + investigation.status)}</dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.colReviewStatus')}</dt>
                <dd>
                  <span
                    className="conn-badge"
                    style={{ ['--tone' as string]: reviewTone(investigation.reviewStatus) }}
                  >
                    {investigation.reviewStatus}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.riskSummaryLabel')}</dt>
                <dd>
                  {bundle?.results?.riskScore !== null &&
                  bundle?.results?.riskScore !== undefined
                    ? `${bundle.results.riskScore} (${bundle.results.riskLevel ?? '—'})`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>{t('apiInvestigations.evidenceCountLabel')}</dt>
                <dd>{evidenceItems.length}</dd>
              </div>
            </dl>
            {bundle?.results?.context?.summary && (
              <div className="stack">
                <h3>{t('apiInvestigations.contextSummaryHeading')}</h3>
                <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {bundle.results.context.summary}
                </p>
              </div>
            )}
          </Card>

          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2>{t('apiReviews.evidenceHeading')}</h2>
              <Button
                tone="outline"
                disabled={verifying || evidenceItems.length === 0}
                onClick={() => void verifyAllSequential()}
              >
                <ShieldCheck size={16} aria-hidden="true" />
                {verifying ? t('apiEvidence.verifying') : t('apiReviews.verifyEvidenceAction')}
              </Button>
            </div>
            <Alert tone="warning">{t('apiReviews.integrityPrerequisiteNotice')}</Alert>

            {evidenceItems.length === 0 ? (
              <Alert tone="info">{t('apiEvidence.emptyState')}</Alert>
            ) : (
              <>
                <p>
                  <small>
                    {t('apiReviews.verifySummary', {
                      total: evidenceItems.length,
                      intact: intactCount,
                      mismatch: mismatchCount,
                      errors: errorCount,
                    })}
                  </small>
                </p>
                <div
                  className="table-wrap"
                  role="region"
                  aria-label={t('apiReviews.evidenceHeading')}
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t('apiEvidence.colId')}</th>
                        <th scope="col">{t('apiEvidence.colKind')}</th>
                        <th scope="col">{t('apiEvidence.colSize')}</th>
                        <th scope="col">{t('apiEvidence.colDigest')}</th>
                        <th scope="col">{t('apiReviews.colVerification')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evidenceItems.map((ev) => {
                        const st = verifyStates[ev.id]
                        return (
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
                            <td className="conn-mono">{ev.digest.slice(0, 16)}…</td>
                            <td>
                              {st ? (
                                <span
                                  className="conn-badge"
                                  style={{
                                    ['--tone' as string]:
                                      st === 'intact'
                                        ? 'var(--success)'
                                        : 'var(--error)',
                                  }}
                                >
                                  {t('apiReviews.verifyStates.' + st)}
                                </span>
                              ) : (
                                t('apiReviews.verifyStates.unchecked')
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          {!canDecideRole && (
            <Alert tone="info">{t('apiReviews.readOnlyRoleNotice')}</Alert>
          )}
          {canDecideRole && !isReviewableInvestigation(investigation) && !verdict && (
            <Alert tone="info">
              {t('apiReviews.notAwaitingNotice', {
                status: investigation.status,
                reviewStatus: investigation.reviewStatus,
              })}
            </Alert>
          )}

          {canReviewNow && (
            <Card className="shell-panel stack">
              <h2>{t('apiReviews.decisionFormHeading')}</h2>
              <Alert tone="warning">{t('apiReviews.checklistLocalOnlyNotice')}</Alert>

              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend>
                  <strong>{t('apiReviews.checklistHeading')}</strong>
                </legend>
                <label className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={checkedSummary}
                    onChange={(e) => setCheckedSummary(e.target.checked)}
                  />
                  <span>{t('apiReviews.checkSummary')}</span>
                </label>
                <label className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={checkedRisk}
                    onChange={(e) => setCheckedRisk(e.target.checked)}
                  />
                  <span>{t('apiReviews.checkRisk')}</span>
                </label>
                <label className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={checkedEvidence}
                    onChange={(e) => setCheckedEvidence(e.target.checked)}
                  />
                  <span>{t('apiReviews.checkEvidence')}</span>
                </label>
              </fieldset>

              <div className="field">
                <label htmlFor="api-review-decision">
                  {t('apiReviews.decisionLabel')}
                </label>
                <select
                  id="api-review-decision"
                  value={decision}
                  onChange={(e) =>
                    setDecision(
                      e.target.value === 'returned' ? 'returned' : 'approved',
                    )
                  }
                >
                  <option value="approved">{t('apiReviews.decisions.approved')}</option>
                  <option value="returned">{t('apiReviews.decisions.returned')}</option>
                </select>
                <small>{t('apiReviews.noRejectNotice')}</small>
              </div>

              <div className="field">
                <label htmlFor="api-review-comment">
                  {t('apiReviews.commentLabel')}
                </label>
                <textarea
                  id="api-review-comment"
                  rows={4}
                  maxLength={REVIEW_COMMENT_MAX}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('apiReviews.commentPlaceholder')}
                />
                <small>
                  {comment.trim().length} / {REVIEW_COMMENT_MAX}
                </small>
              </div>

              <div className="field">
                <label htmlFor="api-review-findings">
                  {t('apiReviews.findingsLabel')}
                </label>
                <textarea
                  id="api-review-findings"
                  rows={3}
                  maxLength={REVIEW_FINDINGS_MAX}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder={t('apiReviews.findingsPlaceholder')}
                />
                <small>
                  {findings.trim().length} / {REVIEW_FINDINGS_MAX}
                </small>
              </div>

              {validationError && <Alert tone="error">{validationError}</Alert>}

              {confirmOpen ? (
                <Card className="shell-panel stack">
                  <Alert tone="warning">
                    {t('apiReviews.confirmDecisionNotice', {
                      decision: t('apiReviews.decisions.' + decision),
                      uid,
                    })}
                  </Alert>
                  <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Button
                      tone="primary"
                      disabled={submitting}
                      onClick={() => void handleSubmit()}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {submitting
                        ? t('apiReviews.submitting')
                        : t('apiReviews.confirmSubmit')}
                    </Button>
                    <Button
                      tone="outline"
                      disabled={submitting}
                      onClick={() => setConfirmOpen(false)}
                    >
                      {t('cancel')}
                    </Button>
                  </div>
                </Card>
              ) : (
                <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Button tone="primary" onClick={handleOpenConfirm}>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {t('apiReviews.submitDecisionAction')}
                  </Button>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
