import { useTranslation } from 'react-i18next'
import { Card, Alert } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import { useApiQuery } from '../../../hooks/useApiQuery'

const ADMIN_TABS = [
  { to: '/admin/officers', labelKey: 'shell.officers', exact: true },
  { to: '/admin/audit', labelKey: 'shell.audit' },
  { to: '/admin/system', labelKey: 'shell.systemStatus' },
  { to: '/admin/risk-config', labelKey: 'dashSimple.actions.riskConfig' },
]
import { apiDashboard, apiHealth, dataSource } from '../../../services'
import { formatIstDateTime } from '../../dashboard/utils/format'

import type { TFunction } from 'i18next'

function statusLabel(t: TFunction, raw: string): string {
  const key = raw.toLowerCase()
  return t(`phase57.statuses.${key}`, { defaultValue: raw })
}

export function ConnectedSystem() {
  const { t, i18n } = useTranslation()
  const health = useApiQuery('system:health', (signal) => apiHealth.check(signal), true, true)
  const summary = useApiQuery('system:ai', (signal) => apiDashboard.summary(undefined, signal))
  const ai = summary.data?.ollama
  return (
    <div className="stack">
      <PageHeader title={t('shell.systemStatus')}>
        <Button
          tone="outline"
          disabled={health.loading || summary.loading}
          onClick={() => {
            health.reload()
            summary.reload()
          }}
        >
          {t('phase57.refresh')}
        </Button>
      </PageHeader>
      <SectionTabs items={ADMIN_TABS} />
      {(health.loading || summary.loading) && <LoadingSpinner />}
      {health.errorKey && (
        <Alert tone="error">
          {t(health.errorKey)} {health.data ? t('phase57.stale') : ''}
        </Alert>
      )}
      <Card className="shell-panel stack">
        <h2>{t('connection.statusHeading')}</h2>
        <dl className="conn-kv">
          <div>
            <dt>{t('connection.dataMode')}</dt>
            <dd>{t(dataSource === 'api' ? 'apiAuth.modeBadge' : 'mock.mock')}</dd>
          </div>
          {health.data && (
            <>
              <div>
                <dt>{t('phase57.backendStatus')}</dt>
                <dd>{statusLabel(t, health.data.status)}</dd>
              </div>
              <div>
                <dt>{t('phase57.applicationVersion')}</dt>
                <dd className="conn-mono">{health.data.version}</dd>
              </div>
              <div>
                <dt>{t('phase57.database')}</dt>
                <dd>{statusLabel(t, health.data.database)}</dd>
              </div>
              <div>
                <dt>{t('phase57.lastRefresh')}</dt>
                <dd>{formatIstDateTime(health.data.checkedAt, i18n.language)}</dd>
              </div>
              <div>
                <dt>{t('phase57.latency')}</dt>
                <dd>{health.data.roundTripMs} ms</dd>
              </div>
            </>
          )}
        </dl>
      </Card>
      <Card className="shell-panel stack">
        <h2>{t('phase57.localAi')}</h2>
        {ai ? (
          <dl className="conn-kv">
            <div>
              <dt>{t('phase57.model')}</dt>
              <dd className="conn-mono">{ai.model}</dd>
            </div>
            <div>
              <dt>{t('phase57.modelStatus')}</dt>
              <dd>{t(ai.available ? 'phase57.available' : 'phase57.unavailable')}</dd>
            </div>
            <div>
              <dt>{t('phase57.aiMode')}</dt>
              <dd>{statusLabel(t, ai.mode)}</dd>
            </div>
            {ai.reason && (
              <div>
                <dt>{t('phase57.reason')}</dt>
                <dd>{statusLabel(t, ai.reason)}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p>{t('phase57.unreported')}</p>
        )}
      </Card>
    </div>
  )
}
