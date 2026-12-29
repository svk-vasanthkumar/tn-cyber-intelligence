import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Module } from '../../config/navigation'
import { Alert, Card } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'

export function ApiFeaturePendingPage({
  module,
}: {
  module?: Module
  plannedPhase?: string
}) {
  const { t } = useTranslation()
  const title = module ? t('shell.' + module.id) : t('apiAuth.pendingTitle')
  return (
    <div className="stack">
      <PageHeader title={title} />
      <Card className="shell-panel stack">
        <Alert tone="info">{t('apiAuth.pendingNotice')}</Alert>
        <p>{t('apiAuth.pendingBody')}</p>
        <div className="row">
          <Link className="btn primary" to="/dashboard">
            {t('shell.returnDashboard')}
          </Link>
        </div>
      </Card>
    </div>
  )
}
