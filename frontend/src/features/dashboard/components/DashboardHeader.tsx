import {
  Calendar,
  Clock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Database,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Officer } from '../../../types/domain/models'
import { Button } from '../../../components/ui/Controls'
import { Alert } from '../../../components/ui/Display'
import { formatIstDate, formatIstTime } from '../utils/format'

export function DashboardHeader({
  officer,
  lastRefreshedAt,
  loading,
  refreshing,
  refreshFailed,
  onRefresh,
}: {
  officer: Officer
  lastRefreshedAt: string | null
  loading: boolean
  refreshing: boolean
  refreshFailed: boolean
  onRefresh: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const todayIst = formatIstDate(new Date(), lang)
  const refreshedLabel = lastRefreshedAt
    ? t('dashboard.lastRefreshed', { time: formatIstTime(lastRefreshedAt, lang) })
    : t('dashboard.notRefreshedYet')

  return (
    <header className="dash-header">
      <div className="dash-header-top">
        <div className="dash-header-title">
          <h1>{t('shell.dashboard')}</h1>
          <h2 className="dash-role-heading">
            {t('dashboard.roleTitles.' + officer.role)}
          </h2>
          <div className="dash-header-meta">
            <span className="dash-header-meta-item">
              <UserCheck aria-hidden="true" />
              <span>
                <strong>{officer.name}</strong> ·{' '}
                {t('auth.roles.' + officer.role)}
              </span>
            </span>
            <span className="dash-header-meta-item">
              <ShieldCheck aria-hidden="true" />
              <span>{t('dashboard.roleUnits.' + officer.role)}</span>
            </span>
            <span className="dash-header-meta-item">
              <Calendar aria-hidden="true" />
              <span>{t('dashboard.currentDate', { date: todayIst })}</span>
            </span>
            <span className="dash-header-meta-item" role="status">
              <Clock aria-hidden="true" />
              <span>{refreshedLabel}</span>
            </span>
          </div>
        </div>
        <div className="dash-header-actions">
          <span className="dash-source-pill">
            <Database aria-hidden="true" />
            {t('dashboard.prototypeBadge')}
          </span>
          <Button
            tone="outline"
            onClick={onRefresh}
            disabled={loading || refreshing}
            aria-label={t('dashboard.refresh')}
          >
            <RefreshCw
              className={refreshing ? 'spin' : undefined}
              aria-hidden="true"
            />
            {t(refreshing ? 'dashboard.refreshing' : 'dashboard.refresh')}
          </Button>
        </div>
      </div>

      <div className="dash-notices">
        <Alert tone="info">
          {t('shell.prototype')} — {t('dashboard.prototypeBanner')}
        </Alert>
        {refreshFailed && (
          <Alert tone="warning">{t('dashboard.refreshFailed')}</Alert>
        )}
      </div>
    </header>
  )
}
