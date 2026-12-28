import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../../components/ui/Navigation'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { apiDashboard, apiHealth, dataSource } from '../../../services'
import { formatIstDateTime } from '../../dashboard/utils/format'

export function ConnectedSystem() {
  const { t, i18n } = useTranslation()
  const health = useApiQuery('system:health', (signal) => apiHealth.check(signal), true, true)
  const summary = useApiQuery('system:ai', (signal) => apiDashboard.summary(undefined, signal))
  const ai = summary.data?.ollama
  return <div className="stack">
    <PageHeader title={t('shell.systemStatus')}>
      <button className="btn outline" disabled={health.loading || summary.loading} onClick={() => {
        health.reload()
        summary.reload()
      }}>{t('phase57.refresh')}</button>
    </PageHeader>
    {(health.loading || summary.loading) && <p role="status">{t('phase57.loading')}</p>}
    {health.errorKey && <p role="alert">{t(health.errorKey)} {health.data && t('phase57.stale')}</p>}
    <dl className="card stack">
      <div><dt>{t('connection.dataMode')}</dt><dd>{dataSource}</dd></div>
      {health.data && <>
        <div><dt>{t('phase57.backendStatus')}</dt><dd>{health.data.status}</dd></div>
        <div><dt>{t('phase57.applicationVersion')}</dt><dd>{health.data.version}</dd></div>
        <div><dt>{t('phase57.database')}</dt><dd>{health.data.database}</dd></div>
        <div><dt>{t('phase57.lastRefresh')}</dt><dd>{formatIstDateTime(health.data.checkedAt, i18n.language)}</dd></div>
        <div><dt>{t('phase57.latency')}</dt><dd>{health.data.roundTripMs} ms</dd></div>
      </>}
    </dl>
    <section className="card stack">
      <h2>{t('phase57.localAi')}</h2>
      {ai ? <dl className="stack">
        <div><dt>{t('phase57.model')}</dt><dd>{ai.model}</dd></div>
        <div><dt>{t('phase57.backendStatus')}</dt><dd>{t(ai.available ? 'phase57.available' : 'phase57.unavailable')}</dd></div>
        <div><dt>{t('phase57.aiMode')}</dt><dd>{ai.mode}</dd></div>
        {ai.reason && <div><dt>{t('phase57.reason')}</dt><dd>{ai.reason}</dd></div>}
      </dl> : <p>{t('phase57.unreported')}</p>}
    </section>
  </div>
}
