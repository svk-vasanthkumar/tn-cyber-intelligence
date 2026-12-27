import { useTranslation } from 'react-i18next'
import type { DatabaseInfo } from '../../../../services/contracts/service'
import { Alert, Card } from '../../../../components/ui/Display'
import { formatNumber } from '../../../dashboard/utils/format'
import '../../../../styles/system.css'

export function DatabaseInformationPanel({
  info,
}: {
  info: DatabaseInfo
}) {
  const { t, i18n } = useTranslation()
  const kib = (info.bytes / 1024).toLocaleString(
    i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
    { maximumFractionDigits: 1 },
  )
  return (
    <Card className="shell-panel stack">
      <h2>{t('admin.system.databaseTitle')}</h2>
      {(info.recovery || !info.writable) && (
        <Alert tone="warning">
          {t(
            info.recovery
              ? 'mock.errors.recovery'
              : 'mock.errors.unavailable',
          )}
        </Alert>
      )}
      <dl className="sys-kv">
        <div>
          <dt>{t('admin.system.schemaVersion')}</dt>
          <dd className="sys-mono">v{info.version}</dd>
        </div>
        <div>
          <dt>{t('admin.system.storageMechanism')}</dt>
          <dd>LocalStorage (tnci.mock.database)</dd>
        </div>
        <div>
          <dt>{t('admin.system.serializedSize')}</dt>
          <dd>
            {t('mock.kib', { value: kib })} ({formatNumber(info.bytes, i18n.language)}{' '}
            B)
          </dd>
        </div>
        <div>
          <dt>{t('admin.system.databaseState')}</dt>
          <dd>
            <span
              className="adm-badge"
              style={{
                ['--tone' as string]:
                  info.recovery || !info.writable
                    ? 'var(--error)'
                    : 'var(--success)',
              }}
            >
              {t(
                info.recovery
                  ? 'admin.system.recoveryRequired'
                  : info.writable
                    ? 'admin.system.writable'
                    : 'admin.system.readOnly',
              )}
            </span>
          </dd>
        </div>
      </dl>
      <p>
        <small>{t('admin.system.serializedSizeNote')}</small>
      </p>
      <h3>{t('mock.counts')}</h3>
      <dl className="sys-db-counts">
        {Object.entries(info.counts).map(([key, count]) => (
          <div key={key} className="sys-db-item">
            <dt>{t('mock.entities.' + key, { defaultValue: key })}</dt>
            <dd>{formatNumber(count, i18n.language)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
