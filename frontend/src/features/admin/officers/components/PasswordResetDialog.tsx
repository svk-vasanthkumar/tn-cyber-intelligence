import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Officer } from '../../../../types/domain/models'
import { OFFICER_LIMITS } from '../../../../services/mock/officers/validation'
import { Alert } from '../../../../components/ui/Display'
import { Button, Input } from '../../../../components/ui/Controls'
import { Modal } from '../../../../components/ui/Overlays'

function PasswordResetForm({
  officer,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  officer: Officer
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: (password: string, confirmPassword: string) => void
}) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (password.trim().length < OFFICER_LIMITS.passwordMin) {
      setLocalError(
        t('admin.officers.validation.passwordMin', {
          min: OFFICER_LIMITS.passwordMin,
        }),
      )
      return
    }
    if (password !== confirmPassword) {
      setLocalError(t('admin.officers.validation.passwordMismatch'))
      return
    }
    setLocalError(null)
    onConfirm(password, confirmPassword)
  }

  return (
    <form className="stack" onSubmit={handleSubmit} noValidate>
      <p>
        {t('admin.officers.resetPasswordIntro', {
          name: officer.name,
          username: officer.username,
        })}
      </p>
      <Alert tone="warning">{t('admin.officers.resetPasswordNotice')}</Alert>
      <Input
        label={t('admin.officers.newPassword')}
        type="password"
        autoComplete="new-password"
        required
        minLength={OFFICER_LIMITS.passwordMin}
        maxLength={OFFICER_LIMITS.passwordMax}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        hint={t('admin.officers.passwordHint', {
          min: OFFICER_LIMITS.passwordMin,
        })}
      />
      <Input
        label={t('admin.officers.confirmPassword')}
        type="password"
        autoComplete="new-password"
        required
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />
      {(localError || error) && <Alert tone="error">{localError ?? error}</Alert>}
      <div className="row justify-end">
        <Button tone="outline" onClick={onClose} disabled={busy}>
          {t('cancel')}
        </Button>
        <Button type="submit" tone="danger" disabled={busy}>
          {busy
            ? t('admin.officers.saving')
            : t('admin.officers.confirmResetPassword')}
        </Button>
      </div>
    </form>
  )
}

export function PasswordResetDialog({
  open,
  officer,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean
  officer: Officer | null
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: (password: string, confirmPassword: string) => void
}) {
  const { t } = useTranslation()
  if (!officer) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('admin.officers.resetPasswordTitle')}
    >
      <PasswordResetForm
        key={`${officer.id}:${open ? 'open' : 'closed'}`}
        officer={officer}
        busy={busy}
        error={error}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    </Modal>
  )
}
