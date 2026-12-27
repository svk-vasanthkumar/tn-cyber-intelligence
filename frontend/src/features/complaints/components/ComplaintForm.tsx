import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  categories,
  type ComplaintCategory,
  type ComplaintEditLockReason,
  type ComplaintSource,
  type Complaint,
} from '../../../types/domain/models'
import {
  COMPLAINT_LIMITS,
  TAMIL_NADU_DISTRICTS,
  validateComplaintFields,
} from '../../../services/mock/complaintValidation'
import { ServiceError, type ComplaintInput } from '../../../services/contracts/service'
import { Button, Input, Select, Textarea } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'
import { ConfirmDialog } from '../../../components/ui/Overlays'
import { categoryLabel } from '../../dashboard/utils/format'
import { translateValidationCode } from '../utils/validation'

export function ComplaintForm({
  mode,
  initial,
  narrativeLocked = false,
  editBlockedReason = null,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'edit'
  initial?: Partial<ComplaintInput>
  narrativeLocked?: boolean
  editBlockedReason?: ComplaintEditLockReason
  onSubmit: (input: ComplaintInput) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [reference, setReference] = useState(initial?.reference ?? '')
  const [source, setSource] = useState<ComplaintSource>(
    initial?.source ?? 'manual',
  )
  const [district, setDistrict] = useState(initial?.district ?? '')
  const [category, setCategory] = useState<ComplaintCategory | ''>(
    initial?.category ?? '',
  )
  const [language, setLanguage] = useState<Complaint['language']>(
    initial?.language ?? 'en',
  )
  const [description, setDescription] = useState(initial?.description ?? '')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)

  const fullyLocked =
    editBlockedReason === 'completed_investigation' ||
    editBlockedReason === 'reviewed_evidence'

  const dirty =
    reference !== (initial?.reference ?? '') ||
    source !== (initial?.source ?? 'manual') ||
    district !== (initial?.district ?? '') ||
    category !== (initial?.category ?? '') ||
    language !== (initial?.language ?? 'en') ||
    description !== (initial?.description ?? '')

  function buildPayload(): ComplaintInput {
    return {
      reference: reference.trim(),
      source: mode === 'edit' ? (initial?.source ?? source) : source,
      district,
      category: category === '' ? null : category,
      language,
      description,
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting || fullyLocked) return

    const payload = buildPayload()
    const rawErrors = validateComplaintFields(payload)
    if (Object.keys(rawErrors).length > 0) {
      const translated: Record<string, string> = {}
      for (const [field, code] of Object.entries(rawErrors)) {
        translated[field] = translateValidationCode(field, code, t)
      }
      setFieldErrors(translated)
      setFormError(null)
      return
    }

    setFieldErrors({})
    setFormError(null)
    setSubmitting(true)
    try {
      await onSubmit(payload)
    } catch (err) {
      if (err instanceof ServiceError) {
        if (err.code === 'conflict' && err.fields?.reference === 'duplicate') {
          setFieldErrors({
            reference: t('complaints.validation.reference_duplicate_existing'),
          })
        } else if (err.fields && Object.keys(err.fields).length > 0) {
          const translated: Record<string, string> = {}
          for (const [field, code] of Object.entries(err.fields)) {
            translated[field] = translateValidationCode(field, code, t)
          }
          setFieldErrors(translated)
        } else {
          setFormError(t(err.translationKey))
        }
      } else {
        setFormError(t('mock.errors.internal'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  function handleCancelClick() {
    if (dirty && !fullyLocked) {
      setConfirmLeave(true)
    } else {
      onCancel()
    }
  }

  const errorEntries = Object.entries(fieldErrors)

  return (
    <>
      <form className="cmp-form" onSubmit={handleSubmit} noValidate>
        {editBlockedReason === 'completed_investigation' && (
          <Alert tone="warning">{t('complaints.form.editBlockedCompleted')}</Alert>
        )}
        {editBlockedReason === 'reviewed_evidence' && (
          <Alert tone="warning">{t('complaints.form.editBlockedReviewed')}</Alert>
        )}
        {!fullyLocked && narrativeLocked && (
          <Alert tone="info">{t('complaints.form.narrativeLockedNote')}</Alert>
        )}

        {(errorEntries.length > 0 || formError) && (
          <div className="cmp-error-summary" role="alert">
            <strong>{formError ?? t('complaints.form.errorSummary')}</strong>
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
          <h2>{t('complaints.form.sectionReference')}</h2>
          <div className="cmp-form-grid">
            <Input
              label={t('complaints.form.reference') + ' *'}
              hint={t('complaints.form.referenceHint')}
              value={reference}
              error={fieldErrors.reference}
              disabled={fullyLocked || submitting}
              maxLength={COMPLAINT_LIMITS.referenceMax}
              onChange={(e) => {
                setReference(e.target.value)
                if (fieldErrors.reference) {
                  setFieldErrors((prev) => {
                    const next = { ...prev }
                    delete next.reference
                    return next
                  })
                }
              }}
              required
            />

            <Select
              label={t('complaints.form.source')}
              hint={
                mode === 'edit' ? t('complaints.form.sourceReadOnly') : undefined
              }
              value={mode === 'edit' ? (initial?.source ?? source) : source}
              disabled={mode === 'edit' || fullyLocked || submitting}
              onChange={(e) => setSource(e.target.value as ComplaintSource)}
            >
              <option value="manual">{t('complaints.sources.manual')}</option>
              <option value="synthetic">
                {t('complaints.sources.synthetic')}
              </option>
              {mode === 'edit' && (
                <option value="import">{t('complaints.sources.import')}</option>
              )}
            </Select>
          </div>
        </Card>

        <Card className="cmp-form-section">
          <h2>{t('complaints.form.sectionClassification')}</h2>
          <div className="cmp-form-grid">
            <Select
              label={t('complaints.form.district') + ' *'}
              value={district}
              error={fieldErrors.district}
              disabled={fullyLocked || submitting}
              onChange={(e) => {
                setDistrict(e.target.value)
                if (fieldErrors.district) {
                  setFieldErrors((prev) => {
                    const next = { ...prev }
                    delete next.district
                    return next
                  })
                }
              }}
              required
            >
              <option value="">{t('complaints.form.selectDistrict')}</option>
              {TAMIL_NADU_DISTRICTS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>

            <Select
              label={t('complaints.form.category')}
              value={category}
              error={fieldErrors.category}
              disabled={fullyLocked || submitting}
              onChange={(e) =>
                setCategory(e.target.value as ComplaintCategory | '')
              }
            >
              <option value="">{t('complaints.form.unclassified')}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {categoryLabel(cat, t)}
                </option>
              ))}
            </Select>

            <Select
              label={t('complaints.form.language') + ' *'}
              value={language}
              disabled={fullyLocked || submitting}
              onChange={(e) =>
                setLanguage(e.target.value as Complaint['language'])
              }
            >
              <option value="en">{t('complaints.languages.en')}</option>
              <option value="ta">{t('complaints.languages.ta')}</option>
              <option value="tanglish">
                {t('complaints.languages.tanglish')}
              </option>
            </Select>
          </div>
        </Card>

        <Card className="cmp-form-section">
          <h2>{t('complaints.form.sectionNarrative')}</h2>
          <Textarea
            label={t('complaints.form.description') + ' *'}
            hint={t('complaints.form.descriptionHint')}
            rows={7}
            value={description}
            error={fieldErrors.description}
            disabled={fullyLocked || narrativeLocked || submitting}
            onChange={(e) => {
              setDescription(e.target.value)
              if (fieldErrors.description) {
                setFieldErrors((prev) => {
                  const next = { ...prev }
                  delete next.description
                  return next
                })
              }
            }}
            required
          />
          <div className="cmp-char-row">
            <span>{t('complaints.form.noDeletionNote')}</span>
            <span>
              {t('complaints.form.charCount', {
                count: description.length,
                max: COMPLAINT_LIMITS.descriptionMax,
              })}
            </span>
          </div>
        </Card>

        <div className="cmp-form-actions">
          <Button tone="outline" onClick={handleCancelClick} disabled={submitting}>
            {t('complaints.form.cancel')}
          </Button>
          {!fullyLocked && (
            <Button type="submit" tone="primary" loading={submitting}>
              {submitting
                ? t('complaints.form.saving')
                : mode === 'create'
                  ? t('complaints.form.saveCreate')
                  : t('complaints.form.saveEdit')}
            </Button>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={confirmLeave}
        title={t('complaints.form.unsavedTitle')}
        onClose={() => setConfirmLeave(false)}
        confirmLabel={t('complaints.form.discard')}
        onConfirm={onCancel}
      >
        <p>{t('complaints.form.unsavedBody')}</p>
      </ConfirmDialog>
    </>
  )
}
