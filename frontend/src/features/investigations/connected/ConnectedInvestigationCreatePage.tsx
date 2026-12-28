import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiComplaints, apiInvestigations } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import { generateInvestigationRequestKey } from '../../../services/http/mappers/investigations'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { apiErrorTranslationKey, canMutateApiData } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedInvestigationCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const preselected = searchParams.get('complaintId') ?? ''
  const [selectedId, setSelectedId] = useState(preselected)
  const [requestKey, setRequestKey] = useState(() => generateInvestigationRequestKey())
  const [submitting, setSubmitting] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [timeoutUncertain, setTimeoutUncertain] = useState(false)

  const { data: complaintPage, loading, errorKey: listErrorKey, reload } = useApiQuery(
    'inv-create-complaints',
    (signal) => apiComplaints.list({ skip: 0, limit: 100, signal }),
  )

  const selectedComplaint =
    complaintPage?.items.find((c) => String(c.id) === selectedId.trim()) ?? null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !canMutate) return
    const parsedId = Number.parseInt(selectedId, 10)
    if (!Number.isInteger(parsedId) || parsedId < 1) {
      setErrorKey('apiData.errors.validation')
      return
    }
    setSubmitting(true)
    setErrorKey(null)
    setTimeoutUncertain(false)
    try {
      const created = await apiInvestigations.create({
        complaintId: parsedId,
        requestKey,
      })
      navigate(`/investigations/${encodeURIComponent(created.id)}`, { replace: true })
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'timeout') {
        setTimeoutUncertain(true)
      }
      setErrorKey(apiErrorTranslationKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.newInvestigation')}
        description={t('apiInvestigations.createDescription')}
      >
        <Link className="btn outline" to="/investigations">
          {t('apiInvestigations.backToList')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('apiInvestigations.asyncExecutionNotice')}</Alert>
      {!canMutate && <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>}

      <Card className="shell-panel stack">
        {loading && <LoadingSpinner />}
        {!loading && listErrorKey && (
          <div className="stack">
            <Alert tone="error">{t(listErrorKey)}</Alert>
            <div>
              <Button tone="outline" onClick={reload}>{t('retry')}</Button>
            </div>
          </div>
        )}

        {errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {timeoutUncertain && (
          <Alert tone="warning">{t('apiInvestigations.timeoutUncertainNotice')}</Alert>
        )}

        {!loading && !listErrorKey && complaintPage && (
          <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
            <div className="field">
              <label htmlFor="api-inv-complaint">{t('apiInvestigations.selectComplaint')} *</label>
              <select
                id="api-inv-complaint"
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value)
                  setRequestKey(generateInvestigationRequestKey())
                  setTimeoutUncertain(false)
                }}
                disabled={!canMutate || submitting}
                required
              >
                <option value="">{t('apiInvestigations.chooseComplaintOption')}</option>
                {complaintPage.items.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    #{c.id} — {c.complaintRef} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            {selectedComplaint && (
              <dl className="conn-kv">
                <div>
                  <dt>{t('apiData.complaints.colRef')}</dt>
                  <dd className="conn-mono">{selectedComplaint.complaintRef}</dd>
                </div>
                <div>
                  <dt>{t('apiData.complaints.colStatus')}</dt>
                  <dd>{t('apiData.statuses.' + selectedComplaint.status)}</dd>
                </div>
                <div>
                  <dt>{t('apiData.complaints.colCategory')}</dt>
                  <dd>{selectedComplaint.category ?? '—'}</dd>
                </div>
                <div>
                  <dt>{t('apiInvestigations.requestKeyLabel')}</dt>
                  <dd className="conn-mono">{requestKey}</dd>
                </div>
              </dl>
            )}

            {selectedComplaint && selectedComplaint.status === 'pending' && (
              <Alert tone="warning">{t('apiInvestigations.pendingComplaintWarning')}</Alert>
            )}

            <p><small>{t('apiInvestigations.unsupportedCreateFieldsNotice')}</small></p>

            <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button type="submit" tone="primary" disabled={!canMutate || submitting || !selectedId}>
                {submitting
                  ? t('apiInvestigations.submitting')
                  : t('apiInvestigations.submitStart')}
              </Button>
              <Link className="btn outline" to="/investigations">
                {t('cancel')}
              </Link>
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
