import { useState, type FormEvent } from 'react'
import { Download, Play, Plus, RefreshCw, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiMonitoring } from '../../../services'
import { triggerBlobDownload } from '../../../services/http/v3Services'
import type { MonitorTarget } from '../../../services/http/dto/processing'
import { defangApiIndicator } from '../../../services/http/mappers/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

type Tab = 'targets' | 'alerts'

export function ConnectedMonitoringPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const canManage = officer?.role === 'administrator' || officer?.role === 'investigator'

  const [tab, setTab] = useState<Tab>('targets')
  const [targetVal, setTargetVal] = useState('')
  const [targetType, setTargetType] = useState<'url' | 'domain'>('domain')
  const [intervalSec, setIntervalSec] = useState(3600)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [selectedTarget, setSelectedTarget] = useState<MonitorTarget | null>(null)
  const [ackFilter, setAckFilter] = useState('')
  const [targetSkip, setTargetSkip] = useState(0)
  const [alertSkip, setAlertSkip] = useState(0)
  const [exportErr, setExportErr] = useState<string | null>(null)
  const PAGE_SIZE = 25

  const targetsQuery = useApiQuery(
    `mon-targets:${targetSkip}`,
    (signal) => apiMonitoring.listTargets({ skip: targetSkip, limit: PAGE_SIZE }, signal),
    tab === 'targets',
  )
  const snapshotsQuery = useApiQuery(
    `mon-snaps:${selectedTarget?.id ?? ''}`,
    (signal) => apiMonitoring.listSnapshots(selectedTarget!.id, { limit: 25 }, signal),
    Boolean(selectedTarget) && tab === 'targets',
  )
  const alertsQuery = useApiQuery(
    `mon-alerts:${ackFilter}:${alertSkip}`,
    (signal) =>
      apiMonitoring.listAlerts(
        {
          acknowledged: ackFilter === '' ? undefined : ackFilter === 'true',
          skip: alertSkip,
          limit: PAGE_SIZE,
        },
        signal,
      ),
    tab === 'alerts',
  )

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!targetVal.trim() || busy) return
    setBusy(true)
    setMsg(null)
    setErr(null)
    try {
      await apiMonitoring.createTarget({
        target: targetVal.trim(),
        target_type: targetType,
        interval_seconds: intervalSec,
        enabled,
      })
      setTargetVal('')
      setMsg(t('v3.monitoring.createdTarget'))
      targetsQuery.reload()
    } catch (cause) {
      setErr(apiErrorTranslationKey(cause))
    } finally {
      setBusy(false)
    }
  }

  async function handleToggle(row: MonitorTarget) {
    setErr(null)
    try {
      await apiMonitoring.updateTarget(row.id, { enabled: !row.enabled })
      targetsQuery.reload()
    } catch (cause) {
      setErr(apiErrorTranslationKey(cause))
    }
  }

  async function handleRun(row: MonitorTarget) {
    setMsg(null)
    setErr(null)
    try {
      const res = await apiMonitoring.runTarget(row.id)
      const status = typeof res.status === 'string' ? res.status : 'completed'
      setMsg(
        status === 'disabled'
          ? t('v3.monitoring.externalDisabledState')
          : t('v3.monitoring.runCompleted', { status }),
      )
      targetsQuery.reload()
      if (selectedTarget?.id === row.id) snapshotsQuery.reload()
    } catch (cause) {
      setErr(apiErrorTranslationKey(cause))
    }
  }

  async function handleCancel(row: MonitorTarget) {
    setErr(null)
    try {
      await apiMonitoring.cancelTarget(row.id)
      targetsQuery.reload()
    } catch (cause) {
      setErr(apiErrorTranslationKey(cause))
    }
  }

  async function handleExport(format: 'csv' | 'xlsx') {
    setExportErr(null)
    try {
      const blob = await apiMonitoring.exportAlerts(format)
      triggerBlobDownload(blob, `monitoring_alerts.${format}`)
    } catch (cause) {
      setExportErr(apiErrorTranslationKey(cause))
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.monitoring.title')}
        description={t('v3.monitoring.description')}
      />

      <Alert tone="info">{t('v3.monitoring.disabledPolicyNotice')}</Alert>

      <div className="row" role="tablist" aria-label={t('v3.monitoring.title')} style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
        <Button role="tab" aria-selected={tab === 'targets'} tone={tab === 'targets' ? 'primary' : 'outline'} onClick={() => setTab('targets')}>
          {t('v3.monitoring.tabs.targets')}
        </Button>
        <Button role="tab" aria-selected={tab === 'alerts'} tone={tab === 'alerts' ? 'primary' : 'outline'} onClick={() => setTab('alerts')}>
          {t('v3.monitoring.tabs.alerts')}
        </Button>
      </div>

      {tab === 'targets' && (
        <>
          {canManage && (
            <Card className="shell-panel stack">
              <h2>{t('v3.monitoring.addTargetHeading')}</h2>
              <form className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={(e) => void handleCreate(e)}>
                <div className="field" style={{ flex: '1 1 16rem' }}>
                  <label htmlFor="mon-val">{t('v3.collection.colTarget')}</label>
                  <input id="mon-val" value={targetVal} onChange={(e) => setTargetVal(e.target.value)} placeholder="example.invalid" required />
                </div>
                <div className="field">
                  <label htmlFor="mon-type">{t('apiData.indicators.colType')}</label>
                  <select id="mon-type" value={targetType} onChange={(e) => setTargetType(e.target.value === 'url' ? 'url' : 'domain')}>
                    <option value="domain">Domain</option>
                    <option value="url">URL</option>
                  </select>
                </div>
                <div className="field" style={{ maxWidth: '10rem' }}>
                  <label htmlFor="mon-int">{t('v3.monitoring.intervalLabel')}</label>
                  <input id="mon-int" type="number" min={60} max={604800} value={intervalSec} onChange={(e) => setIntervalSec(Number(e.target.value))} required />
                </div>
                <label className="row" style={{ gap: '0.4rem', alignItems: 'center', minHeight: '2.5rem' }}>
                  <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                  <span>{t('v3.monitoring.enabledLabel')}</span>
                </label>
                <Button type="submit" tone="primary" disabled={busy}>
                  <Plus size={16} aria-hidden="true" />
                  {t('v3.monitoring.addTargetAction')}
                </Button>
              </form>
            </Card>
          )}
          {msg && <Alert tone="success">{msg}</Alert>}
          {err && <Alert tone="error">{t(err)}</Alert>}

          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>{t('v3.monitoring.targetsHeading')}</h2>
              <Button tone="outline" disabled={targetsQuery.loading} onClick={targetsQuery.reload}>
                <RefreshCw size={16} aria-hidden="true" />
                {t('complaints.refresh')}
              </Button>
            </div>
            {targetsQuery.loading && <LoadingSpinner />}
            {targetsQuery.errorKey && <Alert tone="error">{t(targetsQuery.errorKey)}</Alert>}
            {targetsQuery.data && targetsQuery.data.items.length === 0 && (
              <Alert tone="info">{t('v3.monitoring.emptyTargets')}</Alert>
            )}
            {targetsQuery.data && targetsQuery.data.items.length > 0 && (
              <>
              <div className="table-wrap" role="region" aria-label={t('v3.monitoring.targetsHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('v3.collection.colTarget')}</th>
                      <th scope="col">{t('apiData.indicators.colType')}</th>
                      <th scope="col">{t('v3.monitoring.intervalLabel')}</th>
                      <th scope="col">{t('v3.monitoring.enabledLabel')}</th>
                      <th scope="col">{t('apiInvestigations.colStatus')}</th>
                      <th scope="col">{t('apiData.complaints.colAction')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targetsQuery.data.items.map((row) => (
                      <tr key={row.id}>
                        <td className="conn-mono">{defangApiIndicator(row.target)}</td>
                        <td>{row.target_type}</td>
                        <td>{row.interval_seconds}s</td>
                        <td>{row.enabled ? t('yes') : t('no')}</td>
                        <td>{row.last_status}</td>
                        <td>
                          <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                            <Button tone="outline" onClick={() => setSelectedTarget(row)}>{t('v3.monitoring.snapshotsAction')}</Button>
                            {canManage && (
                              <>
                                <Button tone="outline" onClick={() => void handleToggle(row)}>{row.enabled ? t('v3.monitoring.disable') : t('v3.monitoring.enable')}</Button>
                                <Button tone="outline" onClick={() => void handleRun(row)}>
                                  <Play size={14} aria-hidden="true" />
                                  {t('v3.monitoring.runNow')}
                                </Button>
                                {row.running && (
                                  <Button tone="outline" onClick={() => void handleCancel(row)}>
                                    <XCircle size={14} aria-hidden="true" />
                                    {t('cancel')}
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {targetsQuery.data.total > PAGE_SIZE && (
                <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <small>{t('apiReviews.pageRange', { from: targetSkip + 1, to: Math.min(targetSkip + PAGE_SIZE, targetsQuery.data.total), total: targetsQuery.data.total })}</small>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <Button tone="outline" disabled={targetSkip === 0} onClick={() => setTargetSkip(Math.max(0, targetSkip - PAGE_SIZE))}>{t('previous')}</Button>
                    <Button tone="outline" disabled={targetSkip + PAGE_SIZE >= targetsQuery.data.total} onClick={() => setTargetSkip(targetSkip + PAGE_SIZE)}>{t('next')}</Button>
                  </div>
                </div>
              )}
              </>
            )}
          </Card>

          {selectedTarget && (
            <Card className="shell-panel stack">
              <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 className="conn-mono">{t('v3.monitoring.snapshotsHeading')}: {defangApiIndicator(selectedTarget.target)}</h2>
                <Button tone="outline" onClick={() => setSelectedTarget(null)}>{t('cancel')}</Button>
              </div>
              {snapshotsQuery.loading && <LoadingSpinner />}
              {snapshotsQuery.errorKey && <Alert tone="error">{t(snapshotsQuery.errorKey)}</Alert>}
              {snapshotsQuery.data && snapshotsQuery.data.items.length === 0 && (
                <Alert tone="info">{t('v3.monitoring.emptySnapshots')}</Alert>
              )}
              {snapshotsQuery.data && snapshotsQuery.data.items.length > 0 && (
                <div className="table-wrap" role="region" aria-label={t('v3.monitoring.snapshotsHeading')} tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t('apiInvestigations.colStatus')}</th>
                        <th scope="col">{t('v3.monitoring.colChanges')}</th>
                        <th scope="col">{t('v3.websiteIntel.colCapturedAt')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshotsQuery.data.items.map((s) => (
                        <tr key={s.id}>
                          <td>{s.status}</td>
                          <td style={{ overflowWrap: 'anywhere' }}>{Array.isArray(s.changes) ? s.changes.length + ' change(s)' : Object.keys(s.changes || {}).join(', ') || '—'}</td>
                          <td>{formatIstDateTime(s.captured_at, i18n.language)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {tab === 'alerts' && (
        <Card className="shell-panel stack">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{t('v3.monitoring.alertsHeading')}</h2>
            <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <Button tone="outline" onClick={() => void handleExport('csv')}>
                <Download size={16} aria-hidden="true" />
                CSV
              </Button>
              <Button tone="outline" onClick={() => void handleExport('xlsx')}>
                <Download size={16} aria-hidden="true" />
                XLSX
              </Button>
              <Button tone="outline" disabled={alertsQuery.loading} onClick={alertsQuery.reload}>
                <RefreshCw size={16} aria-hidden="true" />
                {t('complaints.refresh')}
              </Button>
            </div>
          </div>
          {exportErr && <Alert tone="error">{t(exportErr)}</Alert>}
          <div className="field" style={{ maxWidth: '14rem' }}>
            <label htmlFor="al-ack">{t('v3.monitoring.colAcknowledged')}</label>
            <select id="al-ack" value={ackFilter} onChange={(e) => { setAckFilter(e.target.value); setAlertSkip(0) }}>
              <option value="">{t('apiInvestigations.allStatuses')}</option>
              <option value="false">Unacknowledged</option>
              <option value="true">Acknowledged</option>
            </select>
          </div>
          {alertsQuery.loading && <LoadingSpinner />}
          {alertsQuery.errorKey && <Alert tone="error">{t(alertsQuery.errorKey)}</Alert>}
          {alertsQuery.data && alertsQuery.data.items.length === 0 && (
            <Alert tone="info">{t('v3.monitoring.emptyAlerts')}</Alert>
          )}
          {alertsQuery.data && alertsQuery.data.items.length > 0 && (
            <>
            <div className="table-wrap" role="region" aria-label={t('v3.monitoring.alertsHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('v3.monitoring.colSeverity')}</th>
                    <th scope="col">{t('v3.monitoring.colChangeType')}</th>
                    <th scope="col">{t('apiReports.summaryHeading')}</th>
                    <th scope="col">{t('v3.monitoring.colAcknowledged')}</th>
                    <th scope="col">{t('apiData.complaints.colCreated')}</th>
                  </tr>
                </thead>
                <tbody>
                  {alertsQuery.data.items.map((a) => (
                    <tr key={a.id}>
                      <td>{a.severity}</td>
                      <td>{a.change_type.replace(/_/g, ' ')}</td>
                      <td style={{ overflowWrap: 'anywhere' }}>{a.summary}</td>
                      <td>{a.acknowledged ? t('yes') : t('no')}</td>
                      <td>{formatIstDateTime(a.created_at, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {alertsQuery.data.total > PAGE_SIZE && (
              <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                <small>{t('apiReviews.pageRange', { from: alertSkip + 1, to: Math.min(alertSkip + PAGE_SIZE, alertsQuery.data.total), total: alertsQuery.data.total })}</small>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <Button tone="outline" disabled={alertSkip === 0} onClick={() => setAlertSkip(Math.max(0, alertSkip - PAGE_SIZE))}>{t('previous')}</Button>
                  <Button tone="outline" disabled={alertSkip + PAGE_SIZE >= alertsQuery.data.total} onClick={() => setAlertSkip(alertSkip + PAGE_SIZE)}>{t('next')}</Button>
                </div>
              </div>
            )}
            </>
          )}
        </Card>
      )}
    </div>
  )
}
