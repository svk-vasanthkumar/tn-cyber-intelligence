import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Officer, OfficerRole } from '../../../../types/domain/models'
import { SUPPORTED_ROLES } from '../../../../services/mock/officers/validation'
import { getRolePermissions } from '../../../../services/mock/permissions'
import { Alert } from '../../../../components/ui/Display'
import { Button, Select } from '../../../../components/ui/Controls'
import { Modal } from '../../../../components/ui/Overlays'

function RoleChangeForm({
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
  onConfirm: (nextRole: OfficerRole) => void
}) {
  const { t } = useTranslation()
  const [nextRole, setNextRole] = useState<OfficerRole>(officer.role)

  const beforePerms = getRolePermissions(officer.role)
  const afterPerms = getRolePermissions(nextRole)
  const unchanged = nextRole === officer.role

  return (
    <div className="stack">
      <p>
        {t('admin.officers.changeRoleIntro', {
          name: officer.name,
          username: officer.username,
        })}
      </p>
      <Select
        label={t('admin.officers.newRole')}
        value={nextRole}
        onChange={(event) => setNextRole(event.target.value as OfficerRole)}
      >
        {SUPPORTED_ROLES.map((role) => (
          <option key={role} value={role}>
            {t('auth.roles.' + role)}
          </option>
        ))}
      </Select>
      <div className="adm-perm-diff">
        <div>
          <strong>
            {t('admin.officers.beforeRole', {
              role: t('auth.roles.' + officer.role),
            })}
          </strong>
          <ul className="adm-perm-list">
            {beforePerms.map((perm) => (
              <li key={perm} className="adm-badge">
                {t('admin.permissions.keys.' + perm)}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <strong>
            {t('admin.officers.afterRole', {
              role: t('auth.roles.' + nextRole),
            })}
          </strong>
          <ul className="adm-perm-list">
            {afterPerms.map((perm) => (
              <li
                key={perm}
                className="adm-badge"
                style={{ ['--tone' as string]: 'var(--primary)' }}
              >
                {t('admin.permissions.keys.' + perm)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Alert tone="warning">{t('admin.officers.roleChangeConsequence')}</Alert>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="row justify-end">
        <Button tone="outline" onClick={onClose} disabled={busy}>
          {t('cancel')}
        </Button>
        <Button
          tone="primary"
          disabled={busy || unchanged}
          onClick={() => onConfirm(nextRole)}
        >
          {busy
            ? t('admin.officers.saving')
            : t('admin.officers.confirmRoleChange')}
        </Button>
      </div>
    </div>
  )
}

export function RoleChangeDialog({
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
  onConfirm: (nextRole: OfficerRole) => void
}) {
  const { t } = useTranslation()
  if (!officer) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('admin.officers.changeRoleTitle')}
    >
      <RoleChangeForm
        key={`${officer.id}:${officer.role}:${open ? 'open' : 'closed'}`}
        officer={officer}
        busy={busy}
        error={error}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    </Modal>
  )
}
