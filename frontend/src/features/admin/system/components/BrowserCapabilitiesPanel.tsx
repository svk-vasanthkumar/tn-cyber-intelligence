import { useTranslation } from 'react-i18next'
import type { SystemDiagnosticsInfo } from '../../../../types/domain/models'
import { Alert, Card } from '../../../../components/ui/Display'
import { formatIstDateTime } from '../../../dashboard/utils/format'
import '../../../../styles/system.css'

export function BrowserCapabilitiesPanel({
  diagnostics,
}: {
  diagnostics: SystemDiagnosticsInfo
}) {
  const { t, i18n } = useTranslation()
  const { browser, backendTarget } = diagnostics
  const capability = (ok: boolean) => (
    <span
      className="adm-badge"
      style={{ ['--tone' as string]: ok ? 'var(--success)' : 'var(--error)' }}
    >
      {t(ok ? 'admin.system.available' : 'admin.system.unavailable')}
    </span>
  )

  return (
    <Card className="shell-panel stack">
      <div className="adm-toolbar">
        <h2>{t('admin.system.browserDiagnosticsTitle')}</h2>
        <small>{formatIstDateTime(diagnostics.checkedAt, i18n.language)}</small>
      </div>
      <Alert tone="info">{t('admin.system.noHostTelemetryNotice')}</Alert>
      <dl className="sys-kv">
        <div>
          <dt>{t('admin.system.localStorage')}</dt>
          <dd>{capability(browser.localStorageAvailable)}</dd>
        </div>
        <div>
          <dt>{t('admin.system.webCrypto')}</dt>
          <dd>{capability(browser.webCryptoAvailable)}</dd>
        </div>
        <div>
          <dt>{t('admin.system.webLocks')}</dt>
          <dd>{capability(browser.webLocksAvailable)}</dd>
        </div>
        <div>
          <dt>{t('admin.system.storageEstimate')}</dt>
          <dd>
            {browser.storageEstimate
              ? t('admin.system.estimateValue', {
                  used: (browser.storageEstimate.usageBytes / (1024 * 1024)).toFixed(2),
                  quota: (browser.storageEstimate.quotaBytes / (1024 * 1024)).toFixed(0),
                })
              : t('admin.system.unavailable')}
          </dd>
        </div>
      </dl>
      <h3>{t('admin.system.targetEnvironmentTitle')}</h3>
      <dl className="sys-kv">
        <div>
          <dt>{t('admin.system.projectName')}</dt>
          <dd>{backendTarget.projectName}</dd>
        </div>
        <div>
          <dt>{t('admin.system.apiPrefix')}</dt>
          <dd className="sys-mono">{backendTarget.apiPrefix}</dd>
        </div>
        <div>
          <dt>{t('admin.system.maxUpload')}</dt>
          <dd>
            {(backendTarget.maxUploadSizeBytes / (1024 * 1024)).toFixed(0)} MB /{' '}
            {backendTarget.maxUploadRows} rows
          </dd>
        </div>
        <div>
          <dt>{t('admin.system.tokenDefault')}</dt>
          <dd>{backendTarget.tokenMinutesDefault} min</dd>
        </div>
        <div>
          <dt>{t('admin.system.sourceReference')}</dt>
          <dd className="sys-mono">{backendTarget.sourceFile}</dd>
        </div>
      </dl>
    </Card>
  )
}
