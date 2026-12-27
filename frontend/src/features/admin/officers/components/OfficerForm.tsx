import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OfficerRole } from '../../../../types/domain/models'
import {
  normalizeUsername,
  OFFICER_LIMITS,
  SUPPORTED_ROLES,
} from '../../../../services/mock/officers/validation'
import { Alert } from '../../../../components/ui/Display'
import { Button, Input, Select, Switch } from '../../../../components/ui/Controls'

export interface OfficerFormValues {
  username: string
  name: string
  role: OfficerRole
  active: boolean
  password: string
  confirmPassword: string
}

export function OfficerForm({
  mode,
  initialValues,
  busy,
  serverError,
  onDirtyChange,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'edit'
  initialValues: OfficerFormValues
  busy: boolean
  serverError: string | null
  onDirtyChange?: (dirty: boolean) => void
  onSubmit: (values: OfficerFormValues) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [values, setValues] = useState<OfficerFormValues>(initialValues)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function patch<K extends keyof OfficerFormValues>(
    key: K,
    value: OfficerFormValues[K],
  ) {
    setValues((prev) => {
      const next = { ...prev, [key]: value }
      if (onDirtyChange) {
        const dirty =
          next.username !== initialValues.username ||
          next.name !== initialValues.name ||
          next.role !== initialValues.role ||
          next.active !== initialValues.active ||
          next.password !== initialValues.password ||
          next.confirmPassword !== initialValues.confirmPassword
        onDirtyChange(dirty)
      }
      return next
    })
  }

  function validate(): boolean {
    const next: Record<string, string> = {}
    const normalized = normalizeUsername(values.username)
    if (!OFFICER_LIMITS.usernamePattern.test(normalized)) {
      next.username = t('admin.officers.validation.usernameFormat')
    }
    const trimmedName = values.name.trim()
    if (!trimmedName || trimmedName.length > OFFICER_LIMITS.nameMax) {
      next.name = t('admin.officers.validation.nameLength', {
        max: OFFICER_LIMITS.nameMax,
      })
    }
    if (mode === 'create') {
      if (values.password.trim().length < OFFICER_LIMITS.passwordMin) {
        next.password = t('admin.officers.validation.passwordMin', {
          min: OFFICER_LIMITS.passwordMin,
        })
      }
      if (values.password !== values.confirmPassword) {
        next.confirmPassword = t('admin.officers.validation.passwordMismatch')
      }
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!validate() || busy) return
        onSubmit({
          ...values,
          username: normalizeUsername(values.username),
          name: values.name.trim(),
        })
      }}
    >
      {(serverError || Object.keys(errors).length > 0) && (
        <Alert tone="error">
          {serverError ?? t('admin.officers.validation.summary')}
        </Alert>
      )}
      <div className="adm-form-grid">
        <Input
          label={t('admin.officers.username')}
          required
          autoComplete="off"
          maxLength={OFFICER_LIMITS.usernameMax}
          value={values.username}
          error={errors.username}
          hint={t('admin.officers.usernameHint')}
          onChange={(event) => patch('username', event.target.value)}
        />
        <Input
          label={t('admin.officers.displayName')}
          required
          maxLength={OFFICER_LIMITS.nameMax}
          value={values.name}
          error={errors.name}
          onChange={(event) => patch('name', event.target.value)}
        />
        {mode === 'create' && (
          <>
            <Select
              label={t('admin.officers.role')}
              value={values.role}
              onChange={(event) =>
                patch('role', event.target.value as OfficerRole)
              }
            >
              {SUPPORTED_ROLES.map((role) => (
                <option key={role} value={role}>
                  {t('auth.roles.' + role)}
                </option>
              ))}
            </Select>
            <div className="flex items-end">
              <Switch
                checked={values.active}
                label={t('admin.officers.accountActive')}
                onChange={(event) => patch('active', event.target.checked)}
              />
            </div>
            <Input
              label={t('admin.officers.initialPassword')}
              type="password"
              required
              autoComplete="new-password"
              minLength={OFFICER_LIMITS.passwordMin}
              maxLength={OFFICER_LIMITS.passwordMax}
              value={values.password}
              error={errors.password}
              hint={t('admin.officers.passwordHint', {
                min: OFFICER_LIMITS.passwordMin,
              })}
              onChange={(event) => patch('password', event.target.value)}
            />
            <Input
              label={t('admin.officers.confirmPassword')}
              type="password"
              required
              autoComplete="new-password"
              value={values.confirmPassword}
              error={errors.confirmPassword}
              onChange={(event) => patch('confirmPassword', event.target.value)}
            />
          </>
        )}
      </div>
      {mode === 'edit' && (
        <Alert tone="info">{t('admin.officers.editProfileNote')}</Alert>
      )}
      <div className="row justify-end">
        <Button tone="outline" onClick={onCancel} disabled={busy}>
          {t('cancel')}
        </Button>
        <Button type="submit" tone="primary" disabled={busy}>
          {busy
            ? t('admin.officers.saving')
            : mode === 'create'
              ? t('admin.officers.createSubmit')
              : t('save')}
        </Button>
      </div>
    </form>
  )
}
