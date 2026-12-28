import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { API_CAPABILITIES, runtimeConfig } from '../../services'
import { useAuth } from '../../store/auth'
import { formatIstDateTime } from '../dashboard/utils/format'
import { Alert, Card } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import '../../styles/connection.css'

function toneForStatus(status: string): string {
  if (status === 'integrated') return 'var(--success)'
  if (status === 'pending') return 'var(--info)'
  return 'var(--warning)'
}

export function ApiWorkspaceLanding() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const apiExpiresAt = useAuth((state) => state.apiExpiresAt)

  return (
    <div className="stack">
      <PageHeader
        title={t('apiAuth.workspaceTitle')}
        description={t('apiAuth.workspaceDescription')}
      >
        <Link className="btn outline" to="/connection">
          {t('connection.title')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('apiAuth.noSyntheticNotice')}</Alert>

      {officer && (
        <Card className="shell-panel stack">
          <h2>{t('apiAuth.sessionHeading')}</h2>
          <dl className="conn-kv">
            <div>
              <dt>{t('auth.username')}</dt>
              <dd className="conn-mono">{officer.username}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.role')}</dt>
              <dd>{t('auth.roles.' + officer.role)}</dd>
            </div>
            <div>
              <dt>{t('connection.dataMode')}</dt>
              <dd className="conn-mono">{runtimeConfig.dataMode}</dd>
            </div>
            <div>
              <dt>{t('apiAuth.tokenStorage')}</dt>
              <dd>{t('apiAuth.memoryOnly')}</dd>
            </div>
            <div>
              <dt>{t('apiAuth.tokenExpiresAt')}</dt>
              <dd>
                {apiExpiresAt
                  ? formatIstDateTime(apiExpiresAt, i18n.language)
                  : '—'}
              </dd>
            </div>
          </dl>
          <p>
            <small>{t('apiAuth.identityDisclosure')}</small>
          </p>
        </Card>
      )}

      <Card className="shell-panel stack">
        <h2>{t('connection.capabilitiesTitle')}</h2>
        <div
          className="table-wrap"
          role="region"
          aria-label={t('connection.capabilitiesTitle')}
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{t('connection.colCapability')}</th>
                <th scope="col">{t('connection.colStatus')}</th>
                <th scope="col">{t('connection.colBackendPath')}</th>
                <th scope="col">{t('connection.colPhase')}</th>
              </tr>
            </thead>
            <tbody>
              {API_CAPABILITIES.map((cap) => (
                <tr key={cap.id}>
                  <td>{t('connection.capabilities.' + cap.id)}</td>
                  <td>
                    <span
                      className="conn-badge"
                      style={{ ['--tone' as string]: toneForStatus(cap.status) }}
                    >
                      {t('connection.capStatus.' + cap.status)}
                    </span>
                  </td>
                  <td className="conn-mono">{cap.backendPath ?? '—'}</td>
                  <td>{cap.plannedPhase}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
