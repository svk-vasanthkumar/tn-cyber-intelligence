import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { SpecialistAvailability } from '../../../../types/domain/models'
import { Alert } from '../../../../components/ui/Display'
import { PageHeader } from '../../../../components/ui/Navigation'

export function availabilityTone(availability: SpecialistAvailability): string {
  switch (availability) {
    case 'available':
      return 'var(--success)'
    case 'fallback':
    case 'insufficient':
      return 'var(--warning)'
    case 'failed':
      return 'var(--error)'
    case 'running':
    case 'waiting':
      return 'var(--info)'
    default:
      return 'var(--muted)'
  }
}

export function SpecialistResultHeader({
  investigationId,
  title,
  subtitle,
  availability,
  showOverviewBack = true,
}: {
  investigationId: string
  title: string
  subtitle: string
  availability?: SpecialistAvailability
  showOverviewBack?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="spc-root">
      <div className="spc-header">
        <div className="spc-header-text">
          <PageHeader title={title} description={subtitle} />
        </div>
        <div className="spc-header-actions">
          {availability && (
            <span
              className="spc-badge"
              style={{ ['--tone' as string]: availabilityTone(availability) }}
            >
              {t('specialists.availability.' + availability)}
            </span>
          )}
          <span className="spc-badge">{t('specialists.syntheticBadge')}</span>
          {showOverviewBack && (
            <Link
              className="btn outline"
              to={`/investigations/${encodeURIComponent(investigationId)}/intelligence`}
            >
              <ArrowLeft aria-hidden="true" />
              {t('specialists.backToOverview')}
            </Link>
          )}
          <Link
            className="btn outline"
            to={`/investigations/${encodeURIComponent(investigationId)}`}
          >
            <ArrowLeft aria-hidden="true" />
            {t('specialists.backToInvestigation')}
          </Link>
        </div>
      </div>
      <Alert tone="info">{t('specialists.prototypeBanner')}</Alert>
    </div>
  )
}
