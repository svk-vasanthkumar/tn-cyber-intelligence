import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Textarea } from '../../../components/ui/Controls'
import { Alert } from '../../../components/ui/Display'
import { Modal } from '../../../components/ui/Overlays'

export function ReviewSubmissionDialog({
  open,
  investigationId,
  onClose,
  onConfirm,
}: {
  open: boolean
  investigationId: string
  onClose: () => void
  onConfirm: (note?: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConfirm() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(note.trim() || undefined)
      setNote('')
      onClose()
    } catch (err) {
      setError(
        err instanceof Error && 'translationKey' in err
          ? String((err as { translationKey: string }).translationKey)
          : 'mock.errors.internal',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) {
          setError(null)
          onClose()
        }
      }}
      title={t('reviewFlow.submitTitle')}
    >
      <div className="stack">
        <Alert tone="info">{t('reviewFlow.prototypeBanner')}</Alert>
        <p className="rev-mono">{investigationId}</p>
        <Textarea
          label={t('reviewFlow.submitNote')}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {error && <Alert tone="error">{t(error)}</Alert>}
        <div className="row justify-end">
          <Button tone="outline" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button tone="primary" disabled={busy} onClick={() => void handleConfirm()}>
            {t('reviewFlow.submitConfirm')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
