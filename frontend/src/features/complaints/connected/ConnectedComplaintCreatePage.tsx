import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiComplaints } from '../../../services'
import { API_COMPLAINT_LIMITS } from '../../../services/http/mappers/complaints'
import { TAMIL_NADU_DISTRICTS } from '../../../services/mock/complaintValidation'
import { useAuth } from '../../../store/auth'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, Input, Select, Textarea } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { ConfirmDialog } from '../../../components/ui/Overlays'
import { apiErrorTranslationKey, canMutateApiData } from './apiErrorText'
import '../../../styles/complaints.css'

const COMPLAINT_CATEGORIES = [
  { value: 'UPI / Financial Fraud', key: 'upiFraud' },
  { value: 'KYC / Phishing Fraud', key: 'kycPhishing' },
  { value: 'Investment Fraud', key: 'investment' },
  { value: 'Job / Task Scam', key: 'jobs' },
  { value: 'E-commerce / Shopping Fraud', key: 'shopping' },
  { value: 'Impersonation / Digital Arrest', key: 'digitalArrest' },
  { value: 'Loan App Harassment', key: 'loan' },
  { value: 'Social Media / Messaging Fraud', key: 'messaging' },
  { value: 'Other Cyber Crime', key: 'other' },
] as const

const COMPLAINT_SOURCES = [
  { value: 'manual', key: 'manual' },
  { value: 'ncrp_portal', key: 'ncrp' },
  { value: 'helpline_1930', key: 'helpline' },
  { value: 'station_referral', key: 'station' },
  { value: 'cyber_cell_email', key: 'email' },
  { value: 'social_monitoring', key: 'monitoring' },
] as const

export function ConnectedComplaintCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const [complaintRef, setComplaintRef] = useState('')
  const [category, setCategory] = useState('')
  const [source, setSource] = useState('manual')
  const [district, setDistrict] = useState('')
  const [incidentDate, setIncidentDate] = useState('')
  const [language, setLanguage] = useState('en')
  const [description, setDescription] = useState('')

  const [suspectName, setSuspectName] = useState('')
  const [suspectPhone, setSuspectPhone] = useState('')
  const [suspectEmail, setSuspectEmail] = useState('')
  const [suspectUrl, setSuspectUrl] = useState('')
  const [suspectUpi, setSuspectUpi] = useState('')
  const [suspectAccount, setSuspectAccount] = useState('')
  const [suspectHandle, setSuspectHandle] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmLeave, setConfirmLeave] = useState(false)

  const dirty = Boolean(
    complaintRef ||
      category ||
      source !== 'manual' ||
      district ||
      incidentDate ||
      description ||
      suspectName ||
      suspectPhone ||
      suspectEmail ||
      suspectUrl ||
      suspectUpi ||
      suspectAccount ||
      suspectHandle,
  )

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {}
    const trimmedRef = complaintRef.trim()
    if (!trimmedRef || trimmedRef.length > API_COMPLAINT_LIMITS.referenceMax) {
      errors.complaintRef = t('apiData.complaints.validationRef')
    }
    const trimmedDesc = description.trim()
    if (
      trimmedDesc.length < API_COMPLAINT_LIMITS.descriptionMin ||
      description.length > API_COMPLAINT_LIMITS.descriptionMax
    ) {
      errors.description = t('apiData.complaints.validationDescription')
    }
    if (source.trim().length > API_COMPLAINT_LIMITS.sourceMax) {
      errors.source = t('apiData.complaints.validationSource')
    }
    if (category.trim().length > API_COMPLAINT_LIMITS.categoryMax) {
      errors.category = t('apiData.complaints.validationCategory')
    }
    if (suspectUrl.trim() && !/^https?:\/\//i.test(suspectUrl.trim()) && !suspectUrl.trim().includes('.')) {
      errors.suspectUrl = t('complaintForm.validation.url')
    }
    if (suspectEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suspectEmail.trim())) {
      errors.suspectEmail = t('complaintForm.validation.email')
    }
    if (suspectUpi.trim() && !suspectUpi.trim().includes('@')) {
      errors.suspectUpi = t('complaintForm.validation.upi')
    }
    return errors
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !canMutate) return
    setErrorKey(null)
    const errors = validate()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    const suspectPairs: [string, string][] = [
      ['Suspect Name', suspectName.trim()],
      ['Suspect Mobile', suspectPhone.trim()],
      ['Suspect Email', suspectEmail.trim()],
      ['Suspect URL', suspectUrl.trim()],
      ['Suspect UPI ID', suspectUpi.trim()],
      ['Suspect Bank Account', suspectAccount.trim()],
      ['Suspect Social Handle', suspectHandle.trim()],
    ].filter(([, val]) => Boolean(val)) as [string, string][]

    const metadata: Record<string, string> = {}
    if (district) metadata.district = district
    if (incidentDate) metadata.incident_date = incidentDate
    if (language) metadata.language = language
    if (suspectName.trim()) metadata.suspect_name = suspectName.trim()
    if (suspectPhone.trim()) metadata.suspect_mobile = suspectPhone.trim()
    if (suspectEmail.trim()) metadata.suspect_email = suspectEmail.trim()
    if (suspectUrl.trim()) metadata.suspect_url = suspectUrl.trim()
    if (suspectUpi.trim()) metadata.suspect_upi = suspectUpi.trim()
    if (suspectAccount.trim()) metadata.suspect_bank_account = suspectAccount.trim()
    if (suspectHandle.trim()) metadata.suspect_social_handle = suspectHandle.trim()

    let finalDescription = description.trim()
    if (suspectPairs.length > 0) {
      metadata.original_narrative = description.trim()
      const block = suspectPairs.map(([label, val]) => `${label}: ${val}`).join('\n')
      const combined = `${finalDescription}\n\nSuspect Details:\n${block}`
      if (combined.length > API_COMPLAINT_LIMITS.descriptionMax) {
        setFieldErrors({ description: t('apiData.complaints.validationDescription') })
        return
      }
      finalDescription = combined
    }

    setSubmitting(true)
    try {
      const created = await apiComplaints.create({
        complaintRef: complaintRef.trim(),
        description: finalDescription,
        source: source.trim() || 'manual',
        category: category.trim() || null,
        sourceMetadata: Object.keys(metadata).length > 0 ? metadata : null,
      })
      navigate(`/complaints/${created.id}`, { replace: true })
    } catch (err) {
      setErrorKey(apiErrorTranslationKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  function handleCancel() {
    if (dirty) setConfirmLeave(true)
    else navigate('/complaints')
  }

  const errorEntries = Object.entries(fieldErrors)

  return (
    <div className="cmp-root">
      <PageHeader
        title={t('shell.newComplaint')}
        description={t('complaintForm.subtitle')}
      >
        <Link className="btn outline" to="/complaints">
          {t('apiData.complaints.backToList')}
        </Link>
      </PageHeader>

      {!canMutate && (
        <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>
      )}

      <form className="cmp-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
        {(errorEntries.length > 0 || errorKey) && (
          <div className="cmp-error-summary" role="alert">
            <strong>{errorKey ? t(errorKey) : t('complaints.form.errorSummary')}</strong>
            {errorEntries.length > 0 && (
              <ul>
                {errorEntries.map(([field, message]) => (
                  <li key={field}>{message}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Card className="cmp-form-section">
          <div className="cmp-form-section-head">
            <h2>{t('complaintForm.sections.info')}</h2>
            <p>{t('complaintForm.sections.infoDesc')}</p>
          </div>
          <div className="cmp-form-grid">
            <Input
              label={t('apiData.complaints.colRef') + ' *'}
              placeholder="e.g. NCRP-2026-00412"
              hint={t('complaintForm.hints.reference')}
              required
              maxLength={API_COMPLAINT_LIMITS.referenceMax}
              value={complaintRef}
              error={fieldErrors.complaintRef}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setComplaintRef(e.target.value)
                clearFieldError('complaintRef')
              }}
            />

            <Select
              label={t('apiData.complaints.colCategory')}
              value={category}
              error={fieldErrors.category}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setCategory(e.target.value)
                clearFieldError('category')
              }}
            >
              <option value="">{t('complaintForm.selectCategory')}</option>
              {COMPLAINT_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {t('complaintForm.categories.' + item.key)}
                </option>
              ))}
            </Select>

            <Select
              label={t('apiData.complaints.colSource')}
              value={source}
              error={fieldErrors.source}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setSource(e.target.value)
                clearFieldError('source')
              }}
            >
              {COMPLAINT_SOURCES.map((item) => (
                <option key={item.value} value={item.value}>
                  {t('complaintForm.sources.' + item.key)}
                </option>
              ))}
            </Select>

            <Select
              label={t('complaints.form.district')}
              value={district}
              disabled={!canMutate || submitting}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">{t('complaintForm.selectDistrictOptional')}</option>
              {TAMIL_NADU_DISTRICTS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>

            <Input
              label={t('complaintForm.incidentDate')}
              type="date"
              value={incidentDate}
              disabled={!canMutate || submitting}
              onChange={(e) => setIncidentDate(e.target.value)}
            />

            <Select
              label={t('complaints.form.language')}
              value={language}
              disabled={!canMutate || submitting}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="en">{t('complaints.languages.en')}</option>
              <option value="ta">{t('complaints.languages.ta')}</option>
              <option value="tanglish">{t('complaints.languages.tanglish')}</option>
            </Select>
          </div>
        </Card>

        <Card className="cmp-form-section">
          <div className="cmp-form-section-head">
            <h2>{t('complaintForm.sections.incident')}</h2>
            <p>{t('complaintForm.sections.incidentDesc')}</p>
          </div>
          <Textarea
            label={t('complaintForm.narrativeLabel') + ' *'}
            rows={7}
            required
            maxLength={API_COMPLAINT_LIMITS.descriptionMax}
            value={description}
            error={fieldErrors.description}
            placeholder={t('complaintForm.narrativePlaceholder')}
            disabled={!canMutate || submitting}
            onChange={(e) => {
              setDescription(e.target.value)
              clearFieldError('description')
            }}
          />
          <div className="cmp-char-row">
            <span>{t('complaintForm.hints.extraction')}</span>
            <span>
              {t('apiData.complaints.charCount', {
                count: description.length,
                max: API_COMPLAINT_LIMITS.descriptionMax,
              })}
            </span>
          </div>
        </Card>

        <Card className="cmp-form-section">
          <div className="cmp-form-section-head">
            <h2>{t('complaintForm.sections.suspect')}</h2>
            <p>{t('complaintForm.sections.suspectDesc')}</p>
          </div>
          <div className="cmp-form-grid">
            <Input
              label={t('complaintForm.suspect.name')}
              placeholder={t('complaintForm.suspect.namePlaceholder')}
              value={suspectName}
              maxLength={200}
              disabled={!canMutate || submitting}
              onChange={(e) => setSuspectName(e.target.value)}
            />
            <Input
              label={t('complaintForm.suspect.phone')}
              type="tel"
              placeholder="+91 98XXXXXXXX"
              value={suspectPhone}
              maxLength={50}
              disabled={!canMutate || submitting}
              onChange={(e) => setSuspectPhone(e.target.value)}
            />
            <Input
              label={t('complaintForm.suspect.email')}
              type="email"
              placeholder="suspect@example.com"
              value={suspectEmail}
              error={fieldErrors.suspectEmail}
              maxLength={200}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setSuspectEmail(e.target.value)
                clearFieldError('suspectEmail')
              }}
            />
            <Input
              label={t('complaintForm.suspect.url')}
              type="url"
              placeholder="https://suspicious-link.example"
              value={suspectUrl}
              error={fieldErrors.suspectUrl}
              maxLength={500}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setSuspectUrl(e.target.value)
                clearFieldError('suspectUrl')
              }}
            />
            <Input
              label={t('complaintForm.suspect.upi')}
              placeholder="name@bank"
              value={suspectUpi}
              error={fieldErrors.suspectUpi}
              maxLength={120}
              disabled={!canMutate || submitting}
              onChange={(e) => {
                setSuspectUpi(e.target.value)
                clearFieldError('suspectUpi')
              }}
            />
            <Input
              label={t('complaintForm.suspect.account')}
              placeholder={t('complaintForm.suspect.accountPlaceholder')}
              value={suspectAccount}
              maxLength={120}
              disabled={!canMutate || submitting}
              onChange={(e) => setSuspectAccount(e.target.value)}
            />
            <Input
              label={t('complaintForm.suspect.handle')}
              placeholder="@handle or channel link"
              value={suspectHandle}
              maxLength={200}
              disabled={!canMutate || submitting}
              onChange={(e) => setSuspectHandle(e.target.value)}
            />
          </div>
        </Card>

        <div className="cmp-form-actions">
          <Button tone="outline" onClick={handleCancel} disabled={submitting}>
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            tone="primary"
            loading={submitting}
            disabled={!canMutate}
          >
            {submitting
              ? t('apiData.complaints.submitting')
              : t('apiData.complaints.submitCreate')}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmLeave}
        title={t('complaints.form.unsavedTitle')}
        onClose={() => setConfirmLeave(false)}
        confirmLabel={t('complaints.form.discard')}
        onConfirm={() => navigate('/complaints')}
      >
        <p>{t('complaints.form.unsavedBody')}</p>
      </ConfirmDialog>
    </div>
  )
}
