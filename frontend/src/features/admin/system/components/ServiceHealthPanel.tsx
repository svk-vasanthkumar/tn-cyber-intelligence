import { useTranslation } from 'react-i18next'
import type { SystemHealth } from '../../../../types/domain/models'
import { Alert, Card } from '../../../../components/ui/Display'
import {
  serviceLabel,
  statusLabel,
  statusTone,
} from '../../../dashboard/utils/format'
import '../../../../styles/system.css'

export function ServiceHealthPanel({
  servicesList,
}: {
  servicesList: readonly SystemHealth[]
}) {
  const { t } = useTranslation()
  const availableCount = servicesList.filter((s) => s.status === 'available').length
  return (
    <Card className="shell-panel stack">
      <div className="adm-toolbar">
        <div>
          <h2>{t('admin.system.serviceHealthTitle')}</h2>
          <small>
            {t('admin.system.serviceAvailabilitySummary', {
              available: availableCount,
              total: servicesList.length,
            })}
          </small>
        </div>
        <span
          className="adm-badge"
          style={{ ['--tone' as string]: 'var(--warning)' }}
        >
          {t('admin.system.simulatedBadge')}
        </span>
      </div>
      <Alert tone="warning">{t('admin.system.simulatedHealthNotice')}</Alert>
      <div
        className="table-wrap"
        role="region"
        aria-label={t('admin.system.serviceHealthTitle')}
        tabIndex={0}
      >
        <table>
          <caption className="sr-only">
            {t('admin.system.serviceHealthTitle')}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t('admin.system.serviceName')}</th>
              <th scope="col">{t('admin.system.serviceId')}</th>
              <th scope="col">{t('admin.system.configuredStatus')}</th>
              <th scope="col">{t('admin.system.mode')}</th>
              <th scope="col">{t('admin.system.notes')}</th>
            </tr>
          </thead>
          <tbody>
            {servicesList.map((service) => (
              <tr key={service.id}>
                <td>{serviceLabel(service.id, t)}</td>
                <td className="sys-mono">{service.id}</td>
                <td>
                  <span
                    className="adm-badge"
                    style={{ ['--tone' as string]: statusTone(service.status) }}
                  >
                    {statusLabel(service.status, t)}
                  </span>
                </td>
                <td>{t('admin.system.simulatedBadge')}</td>
                <td>
                  <small>
                    {t('admin.system.serviceNotes.' + service.id, {
                      defaultValue: t('admin.system.defaultServiceNote'),
                    })}
                  </small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
