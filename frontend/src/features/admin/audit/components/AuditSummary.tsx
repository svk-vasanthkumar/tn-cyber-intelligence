import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  ScrollText,
  ShieldX,
  UserCog,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AuditSummaryCounts } from '../../../../services/mock/audit/filtering'
import { DashboardStatCard } from '../../../dashboard/components/DashboardStatCard'
import '../../../../styles/audit.css'

export function AuditSummary({
  filtered,
  allTime,
  isFiltered,
}: {
  filtered: AuditSummaryCounts
  allTime: AuditSummaryCounts
  isFiltered: boolean
}) {
  const { t } = useTranslation()
  const scopeNote = isFiltered
    ? t('admin.audit.filteredOfTotal', { total: allTime.total })
    : t('admin.audit.allTimeTotal')
  return (
    <section aria-labelledby="audit-summary-heading" className="stack">
      <div className="dash-section-heading">
        <h2 id="audit-summary-heading">{t('admin.audit.summaryTitle')}</h2>
        <small>{scopeNote}</small>
      </div>
      <div className="aud-summary-grid">
        <DashboardStatCard
          label={t('admin.audit.stats.total')}
          value={filtered.total}
          icon={ScrollText}
          note={scopeNote}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.success')}
          value={filtered.success}
          icon={CheckCircle2}
          accent="success"
        />
        <DashboardStatCard
          label={t('admin.audit.stats.failed')}
          value={filtered.failed}
          icon={XCircle}
          accent={filtered.failed > 0 ? 'warning' : 'primary'}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.denied')}
          value={filtered.denied}
          icon={ShieldX}
          note={t('admin.audit.deniedNote')}
          accent={filtered.denied > 0 ? 'error' : 'primary'}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.auth')}
          value={filtered.authActivity}
          icon={KeyRound}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.investigation')}
          value={filtered.investigationActivity}
          icon={Activity}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.review')}
          value={filtered.reviewActivity}
          icon={ClipboardCheck}
        />
        <DashboardStatCard
          label={t('admin.audit.stats.admin')}
          value={filtered.adminActivity}
          icon={UserCog}
          accent="maroon"
        />
      </div>
    </section>
  )
}
