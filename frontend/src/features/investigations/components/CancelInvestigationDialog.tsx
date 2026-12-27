import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { INVESTIGATION_LIMITS } from '../../../services/mock/investigationValidation'
import { ServiceError } from '../../../services/contracts/service'
import { Button, Textarea } from '../../../components/ui/Controls'
import { Alert } from '../../../components/ui/Display'
import { Modal } from '../../../components/ui/Overlays'

export function CancelInvestigationDialog({
  open,
  investigationId,
  onClose,
  onConfirm,
}: {
  open: boolean
  investigationId: string
  onClose: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConfirm() {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(reason.trim())
      setReason('')
      onClose()
    } catch (err) {
      setError(
        err instanceof ServiceError
          ? t(err.translationKey)
          : t('mock.errors.internal'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={`${t('investigations.cancelTitle')} · ${investigationId}`}
      onClose={() => {
        if (!submitting) {
          setError(null)
          onClose()
        }
      }}
    >
      <p>{t('investigations.cancelBody')}</p>
      {error && <Alert tone="error">{error}</Alert>}
      <Textarea
        label={t('investigations.cancelReason')}
        maxLength={INVESTIGATION_LIMITS.cancellationReasonMax}
        rows={3}
        value={reason}
        disabled={submitting}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button tone="outline" disabled={submitting} onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button
          tone="danger"
          loading={submitting}
          onClick={() => void handleConfirm()}
        >
          {t('investigations.cancelConfirm')}
        </Button>
      </div>
    </Modal>
  )
}
