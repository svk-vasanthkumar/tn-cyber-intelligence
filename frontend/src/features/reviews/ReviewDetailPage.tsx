import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type {
  ReviewChecklist,
  ReviewDecision,
  ReviewDetailView,
} from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { Button, Checkbox, Select, Textarea } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  RiskBadge,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { Toast } from '../../components/ui/Overlays'
import { formatIstDateTime, statusLabel, statusTone } from '../dashboard/utils/format'
import '../../styles/reviews.css'

const emptyChecklist: ReviewChecklist = {
  complaintsInspected: false,
  intelligenceInspected: false,
  riskInspected: false,
  evidenceIntegrityInspected: false,
  conclusionsReviewed: false,
}

export function ReviewDetailPage() {
  const { investigationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [data, setData] = useState<ReviewDetailView | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  const [checklist, setChecklist] = useState<ReviewChecklist>(emptyChecklist)
  const [decision, setDecision] = useState<ReviewDecision>('approved')
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void services.reviews.detail(investigationId).then(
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
  }, [investigationId, revision])

  async function handleVerifyAll() {
    if (!officer || !data || busy || data.evidence.length === 0) return
    setBusy(true)
    setNotice(null)
    try {
      const results = await services.evidence.batchVerify(
        data.evidence.slice(0, 20).map((e) => e.id),
        { officerId: officer.id },
      )
      const ok = results.filter((r) => r.intact).length
      const bad = results.length - ok
      setNotice({
        tone: bad > 0 ? 'error' : 'success',
        text: `Verified ${results.length} artifact(s): ${ok} intact, ${bad} mismatch/missing.`,
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmitDecision() {
    if (!officer || !data || busy) return
    if (remarks.trim().length < 3) {
      setNotice({ tone: 'error', text: t('reviewFlow.remarksLabel') })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await services.reviews.decide(
        data.entry.investigation.id,
        decision,
        remarks.trim(),
        { officerId: officer.id },
        { checklist },
      )
      setRemarks('')
      setToast(t('reviewFlow.decidedToast'))
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof ServiceError ? t(err.translationKey) : t('failed'),
      })
    } finally {
      setBusy(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="rev-root">
        <Card className="rev-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="rev-root">
        <Card className="rev-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>{error ? t(error.translationKey) : t('mock.errors.not_found')}</p>
            <Link className="btn primary" to="/reviews">
              {t('reviewFlow.backToQueue')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const { entry } = data

  return (
    <div className="rev-root">
      <div className="rev-header">
        <PageHeader
          title={`${t('reviewFlow.detailTitle')}: ${entry.investigation.id}`}
          description={`${entry.sourceReference} · ${entry.ownerName}`}
        />
        <div className="rev-header-actions">
          <Link className="btn outline" to="/reviews">
            <ArrowLeft aria-hidden="true" />
            {t('reviewFlow.backToQueue')}
          </Link>
          <Link
            className="btn outline"
            to={`/investigations/${encodeURIComponent(entry.investigation.id)}`}
          >
            {t('specialists.backToInvestigation')}
          </Link>
        </div>
      </div>

      <Alert tone="info">{t('reviewFlow.prototypeBanner')}</Alert>
      {entry.selfOwned && (
        <Alert tone="warning">{t('reviewFlow.selfReviewNotice')}</Alert>
      )}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <Card className="rev-panel">
        <dl className="rev-meta-grid">
          <div className="rev-meta-item">
            <dt>Review state</dt>
            <dd>
              <span
                className="rev-badge"
                style={{ ['--tone' as string]: statusTone(entry.reviewState) }}
              >
                {t('reviewFlow.states.' + entry.reviewState)}
              </span>
            </dd>
          </div>
          <div className="rev-meta-item">
            <dt>Execution status</dt>
            <dd>{statusLabel(entry.investigation.status, t)}</dd>
          </div>
          <div className="rev-meta-item">
            <dt>Risk (prelim.)</dt>
            <dd>
              {data.risk ? (
                <RiskBadge risk={data.risk.level} />
              ) : (
                t('investigations.notAssessed')
              )}
            </dd>
          </div>
          <div className="rev-meta-item">
            <dt>Evidence count</dt>
            <dd>
              {data.evidence.length} ({entry.evidenceModifiedCount} modified)
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="rev-panel">
        <div className="rev-panel-head">
          <h2>Evidence Integrity Summary</h2>
          <Button
            tone="outline"
            disabled={busy || data.evidence.length === 0}
            onClick={() => void handleVerifyAll()}
          >
            <ShieldCheck aria-hidden="true" />
            {t('evidenceRepo.actions.batchVerify')}
          </Button>
        </div>
        {data.evidence.length === 0 ? (
          <EmptyState title="No evidence artifacts linked to this investigation." />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label="Evidence Integrity Summary"
            tabIndex={0}
          >
            <table className="rev-table">
              <thead>
                <tr>
                  <th scope="col">Evidence ID</th>
                  <th scope="col">Type</th>
                  <th scope="col">Integrity</th>
                  <th scope="col">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {data.evidence.map((ev) => (
                  <tr key={ev.id}>
                    <td className="rev-mono">
                      <Link to={`/evidence/${encodeURIComponent(ev.id)}`}>
                        {ev.id}
                      </Link>
                    </td>
                    <td className="rev-mono">{ev.artifactType ?? 'legacy'}</td>
                    <td>
                      <span
                        className="rev-badge"
                        style={{ ['--tone' as string]: statusTone(ev.integrity) }}
                      >
                        {statusLabel(ev.integrity, t)}
                      </span>
                    </td>
                    <td className="rev-mono">{ev.sha256.slice(0, 16)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {data.canDecide && (
        <Card className="rev-panel">
          <h2>{t('reviewFlow.decisionTitle')}</h2>
          <Alert tone="warning">{t('reviewFlow.approvalNote')}</Alert>
          <div className="rev-checklist">
            <strong>{t('reviewFlow.checklistTitle')}</strong>
            {(Object.keys(emptyChecklist) as (keyof ReviewChecklist)[]).map(
              (key) => (
                <Checkbox
                  key={key}
                  checked={checklist[key]}
                  label={t('reviewFlow.checklist.' + key)}
                  onChange={(e) =>
                    setChecklist((prev) => ({
                      ...prev,
                      [key]: e.target.checked,
                    }))
                  }
                />
              ),
            )}
          </div>
          <Select
            label={t('reviewFlow.decisionLabel')}
            value={decision}
            onChange={(e) => setDecision(e.target.value as ReviewDecision)}
          >
            <option value="approved">{t('reviewFlow.states.approved')}</option>
            <option value="returned">{t('reviewFlow.states.returned')}</option>
            <option value="rejected">{t('reviewFlow.states.rejected')}</option>
          </Select>
          <Textarea
            label={t('reviewFlow.remarksLabel')}
            maxLength={2000}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
          <div className="row">
            <Button
              tone="primary"
              disabled={busy}
              onClick={() => void handleSubmitDecision()}
            >
              {t('reviewFlow.confirmDecision')}
            </Button>
          </div>
        </Card>
      )}

      {data.reviews.length > 0 && (
        <Card className="rev-panel">
          <h2>{t('reviewFlow.historyTitle')}</h2>
          <div
            className="table-wrap"
            role="region"
            aria-label={t('reviewFlow.historyTitle')}
            tabIndex={0}
          >
            <table className="rev-table">
              <thead>
                <tr>
                  <th scope="col">Rev</th>
                  <th scope="col">Reviewer</th>
                  <th scope="col">Decision</th>
                  <th scope="col">Remarks</th>
                  <th scope="col">Time (IST)</th>
                </tr>
              </thead>
              <tbody>
                {data.reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td>{rev.revision ?? 1}</td>
                    <td>{data.reviewerNames[rev.reviewerId] ?? rev.reviewerId}</td>
                    <td>
                      <span
                        className="rev-badge"
                        style={{ ['--tone' as string]: statusTone(rev.decision) }}
                      >
                        {t('reviewFlow.states.' + rev.decision)}
                      </span>
                    </td>
                    <td>{rev.comment}</td>
                    <td>{formatIstDateTime(rev.createdAt, i18n.language)}</td>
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
