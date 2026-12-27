import { Check, Minus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  ALL_PERMISSIONS,
  PERMISSION_MATRIX,
} from '../../../../services/mock/permissions'
import { SUPPORTED_ROLES } from '../../../../services/mock/officers/validation'
import { Card } from '../../../../components/ui/Display'
import '../../../../styles/administration.css'

export function PermissionMatrix({
  highlightRole,
}: {
  highlightRole?: string
}) {
  const { t } = useTranslation()
  return (
    <Card className="shell-panel stack">
      <div>
        <h2>{t('admin.permissions.title')}</h2>
        <p>{t('admin.permissions.description')}</p>
      </div>
      <div
        className="adm-matrix-wrap"
        role="region"
        aria-label={t('admin.permissions.title')}
        tabIndex={0}
      >
        <table className="adm-matrix">
          <caption className="sr-only">{t('admin.permissions.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('admin.permissions.role')}</th>
              {ALL_PERMISSIONS.map((perm) => (
                <th scope="col" key={perm}>
                  {t('admin.permissions.keys.' + perm)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SUPPORTED_ROLES.map((role) => (
              <tr
                key={role}
                aria-current={highlightRole === role ? 'true' : undefined}
              >
                <th scope="row">{t('auth.roles.' + role)}</th>
                {ALL_PERMISSIONS.map((perm) => {
                  const allowed = PERMISSION_MATRIX[role].includes(perm)
                  return (
                    <td key={perm}>
                      <span
                        className="adm-badge"
                        style={{
                          ['--tone' as string]: allowed
                            ? 'var(--success)'
                            : 'var(--muted)',
                        }}
                      >
                        {allowed ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Minus size={14} aria-hidden="true" />
                        )}
                        {t(
                          allowed
                            ? 'admin.permissions.allowed'
                            : 'admin.permissions.denied',
                        )}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stack">
        <h3>{t('admin.permissions.conditionsTitle')}</h3>
        <ul>
          <li>{t('admin.permissions.conditionOwnership')}</li>
          <li>{t('admin.permissions.conditionSelfReview')}</li>
          <li>{t('admin.permissions.conditionEvidenceIntegrity')}</li>
          <li>{t('admin.permissions.conditionActiveAccount')}</li>
          <li>{t('admin.permissions.conditionLastAdmin')}</li>
        </ul>
      </div>
    </Card>
  )
}
