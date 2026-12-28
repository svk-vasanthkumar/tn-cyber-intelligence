import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiComplaints } from '../../../services'
import { API_COMPLAINT_LIMITS } from '../../../services/http/mappers/complaints'
import { useAuth } from '../../../store/auth'
import { Alert, Card } from '../../../components/ui/Display'
import { Button } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { apiErrorTranslationKey, canMutateApiData } from './apiErrorText'

const SUGGESTED_CATEGORIES = [
  'banking',
  'kyc',
  'investment',
  'jobs',
  'shopping',
  'impersonation',
  'digital-arrest',
  'loan',
  'messaging',
] as const

export function ConnectedComplaintCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const [complaintRef, setComplaintRef] = useState('')
  const [description, setDescription] = useState('')
  const [source, setSource] = useState('manual')
  const [category, setCategory] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !canMutate) return
    setErrorKey(null)
    setFieldError(null)

    const trimmedRef = complaintRef.trim()
    if (!trimmedRef || trimmedRef.length > API_COMPLAINT_LIMITS.referenceMax) {
      setFieldError('apiData.complaints.validationRef')
      return
    }
    if (
      description.trim().length < API_COMPLAINT_LIMITS.descriptionMin ||
      description.length > API_COMPLAINT_LIMITS.descriptionMax
    ) {
      setFieldError('apiData.complaints.validationDescription')
      return
    }
    const trimmedSource = source.trim() || 'manual'
    if (trimmedSource.length > API_COMPLAINT_LIMITS.sourceMax) {
      setFieldError('apiData.complaints.validationSource')
      return
    }
    if (category.trim().length > API_COMPLAINT_LIMITS.categoryMax) {
      setFieldError('apiData.complaints.validationCategory')
      return
    }

    setSubmitting(true)
    try {
      const created = await apiComplaints.create({
        complaintRef: trimmedRef,
        description,
        source: trimmedSource,
        category: category.trim() || null,
      })
      navigate(`/complaints/${created.id}`, { replace: true })
    } catch (err) {
      setErrorKey(apiErrorTranslationKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.newComplaint')}
        description={t('apiData.complaints.createDescription')}
      >
        <Link className="btn outline" to="/complaints">
          {t('apiData.complaints.backToList')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('apiData.complaints.unsupportedFieldsNotice')}</Alert>

      {!canMutate && (
        <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>
      )}

      <Card className="shell-panel stack">
        {fieldError && <Alert tone="error">{t(fieldError)}</Alert>}
        {errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

        <form className="stack" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="field">
            <label htmlFor="api-complaint-ref">
              {t('apiData.complaints.colRef')} *
            </label>
            <input
              id="api-complaint-ref"
              type="text"
              required
              maxLength={API_COMPLAINT_LIMITS.referenceMax}
              value={complaintRef}
              onChange={(e) => setComplaintRef(e.target.value)}
              placeholder="TN-API-2026-0001"
              disabled={!canMutate || submitting}
            />
          </div>

          <div className="field">
            <label htmlFor="api-complaint-category">
              {t('apiData.complaints.colCategory')}
            </label>
            <input
              id="api-complaint-category"
              type="text"
              list="api-complaint-categories"
              maxLength={API_COMPLAINT_LIMITS.categoryMax}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={!canMutate || submitting}
            />
            <datalist id="api-complaint-categories">
              {SUGGESTED_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <label htmlFor="api-complaint-source">
              {t('apiData.complaints.colSource')}
            </label>
            <input
              id="api-complaint-source"
              type="text"
              maxLength={API_COMPLAINT_LIMITS.sourceMax}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              disabled={!canMutate || submitting}
            />
          </div>

          <div className="field">
            <label htmlFor="api-complaint-description">
              {t('apiData.complaints.colNarrative')} *
            </label>
            <textarea
              id="api-complaint-description"
              rows={7}
              required
              maxLength={API_COMPLAINT_LIMITS.descriptionMax}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('apiData.complaints.narrativePlaceholder')}
              disabled={!canMutate || submitting}
            />
            <small>
              {t('apiData.complaints.charCount', {
                count: description.length,
                max: API_COMPLAINT_LIMITS.descriptionMax,
              })}
            </small>
          </div>

          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button type="submit" tone="primary" disabled={!canMutate || submitting}>
              {submitting
                ? t('apiData.complaints.submitting')
                : t('apiData.complaints.submitCreate')}
            </Button>
            <Link className="btn outline" to="/complaints">
              {t('cancel')}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  )
}
