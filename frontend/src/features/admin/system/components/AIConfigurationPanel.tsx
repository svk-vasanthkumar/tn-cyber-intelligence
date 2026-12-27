import { useTranslation } from 'react-i18next'
import type { SystemDiagnosticsInfo } from '../../../../types/domain/models'
import { Alert, Card } from '../../../../components/ui/Display'
import '../../../../styles/system.css'

export function AIConfigurationPanel({
  aiConfig,
}: {
  aiConfig: SystemDiagnosticsInfo['aiConfig']
}) {
  const { t } = useTranslation()
  return (
    <Card className="shell-panel stack">
      <div className="adm-toolbar">
        <h2>{t('admin.system.aiConfigTitle')}</h2>
        <span
          className="adm-badge"
          style={{ ['--tone' as string]: 'var(--info)' }}
        >
          {t('admin.system.readOnlyBadge')}
        </span>
      </div>
      <Alert tone="info">{t('admin.system.aiConfigNotice')}</Alert>
      <dl className="sys-kv">
        <div>
          <dt>{t('admin.system.aiModel')}</dt>
          <dd className="sys-mono">{aiConfig.model}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiEndpoint')}</dt>
          <dd className="sys-mono">
            {aiConfig.host}:{aiConfig.port}
          </dd>
        </div>
        <div>
          <dt>{t('admin.system.aiTimeout')}</dt>
          <dd>
            {aiConfig.timeoutSeconds}s ({aiConfig.timeoutRange})
          </dd>
        </div>
        <div>
          <dt>{t('admin.system.aiKeepAlive')}</dt>
          <dd>
            {aiConfig.keepAliveSeconds}s ({aiConfig.keepAliveRange})
          </dd>
        </div>
        <div>
          <dt>{t('admin.system.aiContextWindow')}</dt>
          <dd>{aiConfig.numCtx}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiThreads')}</dt>
          <dd>{aiConfig.numThread}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiPredict')}</dt>
          <dd>{aiConfig.numPredict}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiGpu')}</dt>
          <dd>{aiConfig.numGpu}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiTemperature')}</dt>
          <dd>{aiConfig.temperature}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiMaxInputBytes')}</dt>
          <dd>{aiConfig.maxInputBytes}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiConcurrency')}</dt>
          <dd>{aiConfig.concurrencyGuard}</dd>
        </div>
        <div>
          <dt>{t('admin.system.aiFallback')}</dt>
          <dd>{aiConfig.fallbackPolicy}</dd>
        </div>
        <div>
          <dt>{t('admin.system.sourceReference')}</dt>
          <dd className="sys-mono">{aiConfig.sourceFile}</dd>
        </div>
      </dl>
    </Card>
  )
}
