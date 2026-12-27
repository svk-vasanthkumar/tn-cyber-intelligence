import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { SpecialistAvailability } from '../../../../types/domain/models'
import { Alert, Card, EmptyState } from '../../../../components/ui/Display'

export function SpecialistResultState({
  investigationId,
  availability,
  reason,
}: {
  investigationId: string
  availability: Exclude<SpecialistAvailability, 'available' | 'fallback'>
  reason?: string | null
}) {
  const { t } = useTranslation()
  const tone =
    availability === 'failed'
      ? 'error'
      : availability === 'historical_unavailable' ||
          availability === 'insufficient'
        ? 'warning'
        : 'info'
  return (
    <Card className="spc-panel">
      <Alert tone={tone}>{t('specialists.states.' + availability)}</Alert>
      {reason && <p>{reason}</p>}
      <EmptyState title={t('specialists.availability.' + availability)}>
        <div className="row">
          <Link
            className="btn outline"
            to={`/investigations/agents?investigationId=${encodeURIComponent(investigationId)}`}
          >
            {t('agents.openMonitor')}
          </Link>
          <Link
            className="btn primary"
            to={`/investigations/${encodeURIComponent(investigationId)}`}
          >
            {t('specialists.backToInvestigation')}
          </Link>
        </div>
      </EmptyState>
    </Card>
  )
}
