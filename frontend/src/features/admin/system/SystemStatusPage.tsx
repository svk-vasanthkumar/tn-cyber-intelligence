import { useCallback, useState, useSyncExternalStore } from 'react'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { useMockQuery } from '../../../hooks/useMockQuery'
import { Alert, Card, ErrorState, Skeleton } from '../../../components/ui/Display'
import { Button } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { PrototypeData } from '../../PrototypeData'
import { ServiceHealthPanel } from './components/ServiceHealthPanel'
import { AIConfigurationPanel } from './components/AIConfigurationPanel'
import { WorkflowConfigurationPanel } from './components/WorkflowConfigurationPanel'
import { DatabaseInformationPanel } from './components/DatabaseInformationPanel'
import { BrowserCapabilitiesPanel } from './components/BrowserCapabilitiesPanel'
import '../../../styles/system.css'

export function SystemStatusPage() {
  const { t } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [refreshTick, setRefreshTick] = useState(0)

  const load = useCallback(async () => {
    void refreshTick
    const [systemServices, diagnostics, dbInfo] = await Promise.all([
      services.system.list(),
      services.system.diagnostics(),
      services.prototype.info(),
    ])
    return { systemServices, diagnostics, dbInfo }
  }, [refreshTick])

  const { data, error } = useMockQuery(load)

  return (
    <div className="stack" data-revision={revision}>
      <PageHeader
        title={t('admin.system.title')}
        description={t('admin.system.description')}
      >
        <Button
          tone="outline"
          onClick={() => setRefreshTick((tick) => tick + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {t('dashboard.refresh')}
        </Button>
      </PageHeader>

      <Alert tone="warning">{t('admin.system.bannerNotice')}</Alert>

      {error ? (
        <Card className="shell-panel">
          <ErrorState title={t('mock.errors.unavailable')}>
            <p>{t('admin.system.loadError')}</p>
          </ErrorState>
        </Card>
      ) : !data ? (
        <Card className="shell-panel">
          <Skeleton />
        </Card>
      ) : (
        <>
          <ServiceHealthPanel servicesList={data.systemServices} />
          <div className="sys-grid">
            <BrowserCapabilitiesPanel diagnostics={data.diagnostics} />
            <AIConfigurationPanel aiConfig={data.diagnostics.aiConfig} />
          </div>
          <WorkflowConfigurationPanel />
          <DatabaseInformationPanel info={data.dbInfo} />
        </>
      )}

      <PrototypeData />
    </div>
  )
}
