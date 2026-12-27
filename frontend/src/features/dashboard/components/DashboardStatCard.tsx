import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card } from '../../../components/ui/Display'
import { formatNumber } from '../utils/format'

export type StatAccent =
  'primary' | 'maroon' | 'warning' | 'error' | 'success' | 'gold'

export function DashboardStatCard({
  label,
  value,
  icon: Icon,
  note,
  to,
  linkLabel,
  accent = 'primary',
}: {
  label: string
  value: number | string | null
  icon: LucideIcon
  note?: string
  to?: string
  linkLabel?: string
  accent?: StatAccent
}) {
  const { t, i18n } = useTranslation()
  const display =
    value === null
      ? '—'
      : typeof value === 'number'
        ? formatNumber(value, i18n.language)
        : value

  return (
    <Card className="dash-stat-card" data-accent={accent}>
      <div className="dash-stat-top">
        <span className="dash-stat-label">{label}</span>
        <Icon className="dash-stat-icon" aria-hidden="true" />
      </div>
      <strong className="dash-stat-value">{display}</strong>
      {(note || to) && (
        <div className="dash-stat-foot">
          {note && <span className="dash-stat-note">{note}</span>}
          {to && (
            <Link className="dash-stat-link" to={to}>
              {linkLabel ?? t('dashboard.openModule')}
              <ArrowUpRight aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
    </Card>
  )
}
