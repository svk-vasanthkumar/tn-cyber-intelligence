import { useTranslation } from 'react-i18next'
import type { ServiceError } from '../../../services/contracts/service'
import { Button } from '../../../components/ui/Controls'
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'

export function DashboardEmptyState({
  title,
  description,
  onClearFilters,
}: {
  title?: string
  description?: string
  onClearFilters?: () => void
}) {
  const { t } = useTranslation()
  return (
    <EmptyState title={title ?? t('dashboard.noRecords')}>
      <p>{description ?? t('dashboard.noRecordsHelp')}</p>
      {onClearFilters && (
        <Button tone="outline" onClick={onClearFilters}>
          {t('dashboard.filters.clear')}
        </Button>
      )}
    </EmptyState>
  )
}

export function DashboardErrorState({
  error,
  onRetry,
}: {
  error: ServiceError
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <Card className="dash-panel">
      <ErrorState
        title={t('dashboard.errorTitle')}
        denied={error.status === 403}
      >
        <p>{t(error.translationKey, { defaultValue: t('dashboard.errorHelp') })}</p>
        <small>{t('dashboard.errorHelp')}</small>
        <Button tone="primary" onClick={onRetry}>
          {t('dashboard.retryLoad')}
        </Button>
      </ErrorState>
    </Card>
  )
}

export function DashboardLoadingGrid() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" className="dash-root">
      <span className="dash-sr-only">{t('dashboard.loading')}</span>
      <div className="dash-stats-grid">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="dash-stat-card">
            <Skeleton />
          </Card>
        ))}
      </div>
      <div className="dash-charts-grid">
        {Array.from({ length: 2 }, (_, i) => (
          <Card key={i} className="dash-chart-card">
            <Skeleton />
            <Skeleton />
          </Card>
        ))}
      </div>
    </div>
  )
}
