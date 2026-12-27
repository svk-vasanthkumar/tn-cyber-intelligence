import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { moduleById } from '../../../config/navigation'
import { allows } from '../../../services/mock/permissions'
import type { Officer } from '../../../types/domain/models'
import { Card } from '../../../components/ui/Display'

export interface QuickActionDef {
  moduleId: string
  labelKey: string
  descriptionKey: string
  to?: string
}

export function DashboardQuickActions({
  officer,
  actions,
}: {
  officer: Officer
  actions: readonly QuickActionDef[]
}) {
  const { t } = useTranslation()
  const permitted = actions
    .map((action) => ({ action, module: moduleById(action.moduleId) }))
    .filter(({ module }) => allows(officer.role, module.permission))

  if (!permitted.length) return null

  return (
    <section aria-labelledby="dash-quick-title" className="dash-section">
      <div className="dash-section-heading">
        <h2 id="dash-quick-title">{t('dashboard.sections.quickActions')}</h2>
        <small>{t('dashboard.placeholderNavHint')}</small>
      </div>
      <Card className="dash-panel">
        <div className="dash-quick-grid">
          {permitted.map(({ action, module }) => {
            const Icon = module.icon
            return (
              <Link
                key={action.moduleId + (action.to ?? '')}
                to={action.to ?? module.path}
                className="dash-quick-link"
              >
                <Icon aria-hidden="true" />
                <span className="dash-quick-text">
                  <strong>{t(action.labelKey)}</strong>
                  <small>{t(action.descriptionKey)}</small>
                </span>
              </Link>
            )
          })}
        </div>
      </Card>
    </section>
  )
}
