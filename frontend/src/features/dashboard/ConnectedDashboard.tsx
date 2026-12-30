import { useState } from 'react'
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FilePlus,
  FileSearch,
  FileUp,
  Fingerprint,
  FolderSearch,
  RefreshCw,
  ScrollText,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../components/ui/Navigation'
import { Alert, Card } from '../../components/ui/Display'
import { Button, LoadingSpinner } from '../../components/ui/Controls'
import { useApiQuery } from '../../hooks/useApiQuery'
import { apiDashboard, apiHealth, apiInvestigations } from '../../services'
import { useAuth } from '../../store/auth'
import { CategoryBarChart } from './charts/CategoryBarChart'
import { DashboardStatCard, type StatAccent } from './components/DashboardStatCard'
import { formatIstDateTime } from './utils/format'
import '../../styles/dashboard.css'
import '../../styles/connection.css'

const ACRONYMS = new Set(['upi', 'url', 'ip', 'dns', 'tls', 'html', 'qr', 'kyc', 'btc', 'eth', 'pdf'])
function humanizeEnumKey(raw: string): string {
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase()
      if (ACRONYMS.has(lower)) return lower.toUpperCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

function statusTone(status: string): string {
  switch (status) {
    case 'completed':
    case 'approved':
    case 'healthy':
    case 'connected':
      return 'var(--success)'
    case 'partial':
    case 'queued':
    case 'pending':
    case 'returned':
      return 'var(--warning)'
    case 'running':
      return 'var(--info)'
    case 'failed':
    case 'cancelled':
      return 'var(--error)'
    default:
      return 'var(--muted)'
  }
}

export function ConnectedDashboard() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const role = officer?.role ?? 'analyst'
  const [since, setSince] = useState('')

  const summary = useApiQuery(
    'dashboard:' + since,
    (signal) => apiDashboard.summary(since || undefined, signal),
    true,
    true,
  )
  const recent = useApiQuery(
    'dashboard:recent:' + role,
    (signal) =>
      apiInvestigations.list({ limit: 5, reviewQueue: role === 'reviewer', signal }),
    role !== 'analyst',
    true,
  )
  const health = useApiQuery(
    'dashboard:health',
    (signal) => apiHealth.check(signal),
    role === 'administrator',
    true,
  )

  const stats = summary.data
  const highPriorityCount = stats
    ? (stats.riskLevels.high ?? 0) + (stats.riskLevels.critical ?? 0)
    : 0

  const statusText = health.errorKey
    ? t(health.errorKey)
    : health.data?.status
      ? t(`phase57.statuses.${health.data.status.toLowerCase()}`, {
          defaultValue: humanizeEnumKey(health.data.status),
        })
      : t('phase57.unreported')

  const quickActions: {
    to: string
    label: string
    hint: string
    icon: typeof ClipboardList
    primary?: boolean
  }[] =
    role === 'investigator'
      ? [
          {
            to: '/complaints/new',
            label: t('shell.newComplaint'),
            hint: t('dashSimple.actions.newComplaintHint'),
            icon: FilePlus,
            primary: true,
          },
          {
            to: '/complaints/import',
            label: t('shell.bulkImport'),
            hint: t('dashSimple.actions.importHint'),
            icon: FileUp,
          },
          {
            to: '/investigations/new',
            label: t('shell.newInvestigation'),
            hint: t('dashSimple.actions.startInvHint'),
            icon: FileSearch,
          },
        ]
      : role === 'reviewer'
        ? [
            {
              to: '/reviews',
              label: t('dashSimple.actions.pendingReviews'),
              hint: t('dashSimple.actions.pendingReviewsHint'),
              icon: ClipboardCheck,
              primary: true,
            },
            {
              to: '/reviews/history',
              label: t('dashSimple.actions.reviewHistory'),
              hint: t('dashSimple.actions.reviewHistoryHint'),
              icon: Clock3,
            },
            {
              to: '/reports',
              label: t('navSimple.reportsNotices'),
              hint: t('dashSimple.actions.reportsHint'),
              icon: ScrollText,
            },
          ]
        : role === 'analyst'
          ? [
              {
                to: '/intelligence/correlation',
                label: t('dashSimple.actions.relatedComplaints'),
                hint: t('dashSimple.actions.relatedHint'),
                icon: FolderSearch,
                primary: true,
              },
              {
                to: '/intelligence/indicators',
                label: t('dashSimple.actions.indicators'),
                hint: t('dashSimple.actions.indicatorsHint'),
                icon: Fingerprint,
              },
              {
                to: '/reports',
                label: t('navSimple.reportsNotices'),
                hint: t('dashSimple.actions.reportsHint'),
                icon: ScrollText,
              },
            ]
          : [
              {
                to: '/admin/officers',
                label: t('shell.officers'),
                hint: t('dashSimple.actions.officersHint'),
                icon: Users,
                primary: true,
              },
              {
                to: '/admin/system',
                label: t('shell.systemStatus'),
                hint: t('dashSimple.actions.systemHint'),
                icon: Server,
              },
              {
                to: '/admin/risk-config',
                label: t('dashSimple.actions.riskConfig'),
                hint: t('dashSimple.actions.riskConfigHint'),
                icon: SlidersHorizontal,
              },
              {
                to: '/admin/audit',
                label: t('shell.audit'),
                hint: t('dashSimple.actions.auditHint'),
                icon: ScrollText,
              },
            ]

  const statCards: {
    key: string
    label: string
    value: number | string
    icon: typeof Activity
    accent: StatAccent
    to?: string
  }[] = stats
    ? role === 'investigator'
      ? [
          {
            key: 'totalComplaints',
            label: t('phase57.metrics.totalComplaints'),
            value: stats.totalComplaints,
            icon: ClipboardList,
            accent: 'primary',
            to: '/complaints',
          },
          {
            key: 'pending',
            label: t('phase57.metrics.pending'),
            value: stats.pending,
            icon: Clock3,
            accent: 'warning',
            to: '/complaints',
          },
          {
            key: 'active',
            label: t('phase57.metrics.active'),
            value: stats.active,
            icon: Activity,
            accent: 'gold',
            to: '/investigations',
          },
          {
            key: 'completed',
            label: t('phase57.metrics.completed'),
            value: stats.completed,
            icon: CheckCircle2,
            accent: 'success',
            to: '/investigations',
          },
        ]
      : role === 'reviewer'
        ? [
            {
              key: 'reviewQueue',
              label: t('phase57.metrics.reviewQueue'),
              value: stats.reviewQueue,
              icon: ClipboardCheck,
              accent: 'warning',
              to: '/reviews',
            },
            {
              key: 'highPriority',
              label: t('dashSimple.metrics.highPriority'),
              value: highPriorityCount,
              icon: ShieldAlert,
              accent: 'error',
              to: '/reviews',
            },
            {
              key: 'completed',
              label: t('phase57.metrics.completed'),
              value: stats.completed,
              icon: CheckCircle2,
              accent: 'success',
              to: '/reviews/history',
            },
            {
              key: 'totalInvestigations',
              label: t('phase57.metrics.totalInvestigations'),
              value: stats.totalInvestigations,
              icon: FolderSearch,
              accent: 'primary',
              to: '/investigations',
            },
          ]
        : role === 'analyst'
          ? [
              {
                key: 'totalComplaints',
                label: t('phase57.metrics.totalComplaints'),
                value: stats.totalComplaints,
                icon: ClipboardList,
                accent: 'primary',
                to: '/complaints',
              },
              {
                key: 'totalIndicators',
                label: t('phase57.metrics.totalIndicators'),
                value: stats.totalIndicators,
                icon: Fingerprint,
                accent: 'maroon',
                to: '/intelligence/indicators',
              },
              {
                key: 'highPriority',
                label: t('dashSimple.metrics.highPriority'),
                value: highPriorityCount,
                icon: ShieldAlert,
                accent: 'error',
                to: '/investigations/risk',
              },
              {
                key: 'completed',
                label: t('phase57.metrics.completed'),
                value: stats.completed,
                icon: CheckCircle2,
                accent: 'success',
                to: '/intelligence/correlation',
              },
            ]
          : [
              {
                key: 'totalComplaints',
                label: t('phase57.metrics.totalComplaints'),
                value: stats.totalComplaints,
                icon: ClipboardList,
                accent: 'primary',
                to: '/complaints',
              },
              {
                key: 'active',
                label: t('phase57.metrics.active'),
                value: stats.active,
                icon: Activity,
                accent: 'maroon',
                to: '/investigations',
              },
              {
                key: 'reviewQueue',
                label: t('phase57.metrics.reviewQueue'),
                value: stats.reviewQueue,
                icon: ClipboardCheck,
                accent: 'warning',
                to: '/reviews',
              },
              {
                key: 'systemHealth',
                label: t('phase57.backendStatus'),
                value: statusText,
                icon: Server,
                accent: health.errorKey ? 'error' : 'success',
                to: '/admin/system',
              },
            ]
    : []

  const chartEntries: [string, string, Record<string, number>][] = stats
    ? role === 'reviewer'
      ? [
          ['riskLevels', t('phase57.metrics.riskLevels'), stats.riskLevels],
          ['investigationStatus', t('phase57.metrics.investigationStatus'), stats.investigations],
        ]
      : role === 'analyst'
        ? [
            ['categories', t('phase57.metrics.categories'), stats.categories],
            ['indicatorTypes', t('phase57.metrics.indicatorTypes'), stats.indicatorTypes],
          ]
        : [
            ['categories', t('phase57.metrics.categories'), stats.categories],
            ['riskLevels', t('phase57.metrics.riskLevels'), stats.riskLevels],
          ]
    : []

  return (
    <div className="dash-root">
      <PageHeader
        title={t('shell.dashboard')}
        description={t('dashSimple.roleSubtitles.' + role)}
      >
        <Button
          tone="outline"
          disabled={summary.loading || recent.loading || health.loading}
          onClick={() => {
            summary.reload()
            recent.reload()
            health.reload()
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {t('phase57.refresh')}
        </Button>
      </PageHeader>

      <div className="dash-quick-grid">
        {quickActions.map((action) => {
          const Icon = action.icon
          return (
            <Link key={action.to} className="dash-quick-link" to={action.to}>
              <Icon aria-hidden="true" />
              <span className="dash-quick-text">
                <strong>{action.label}</strong>
                <small>{action.hint}</small>
              </span>
            </Link>
          )
        })}
      </div>

      <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div className="field" style={{ maxWidth: '14rem' }}>
          <label htmlFor="dash-since">{t('dashSimple.fromDate')}</label>
          <input
            id="dash-since"
            type="date"
            value={since}
            onChange={(event) => setSince(event.target.value)}
          />
        </div>
        <div style={{ textAlign: 'right' }}>
          {summary.updatedAt && (
            <small>
              {t('phase57.lastRefresh')}:{' '}
              <time dateTime={summary.updatedAt}>
                {formatIstDateTime(summary.updatedAt, i18n.language)}
              </time>
            </small>
          )}
        </div>
      </div>

      {summary.loading && <LoadingSpinner />}
      {summary.errorKey && (
        <Alert tone="error">
          {t(summary.errorKey)} {stats ? t('phase57.stale') : ''}
        </Alert>
      )}

      {stats && (
        <>
          <div className="dash-stats-grid">
            {statCards.map((card) => (
              <DashboardStatCard
                key={card.key}
                label={card.label}
                value={card.value}
                icon={card.icon}
                accent={card.accent}
                to={card.to}
              />
            ))}
          </div>

          <div className="dash-charts-grid">
            {chartEntries.map(([key, title, counts]) => (
              <CategoryBarChart
                key={key}
                title={title}
                labelHeader={t('phase57.group')}
                data={Object.entries(counts).map(([entryKey, value]) => ({
                  key: entryKey,
                  label: humanizeEnumKey(entryKey),
                  value,
                }))}
              />
            ))}
          </div>
        </>
      )}

      {role !== 'analyst' && (
        <Card className="shell-panel stack">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{t(role === 'reviewer' ? 'phase57.reviewCases' : 'phase57.recentCases')}</h2>
            <Link
              className="dash-panel-link"
              to={role === 'reviewer' ? '/reviews' : '/investigations'}
            >
              {t('dashSimple.viewAll')}
            </Link>
          </div>
          {recent.loading && <LoadingSpinner />}
          {recent.errorKey && (
            <Alert tone="error">
              {t(recent.errorKey)} {recent.data ? t('phase57.stale') : ''}
            </Alert>
          )}
          {recent.data && (
            recent.data.items.length > 0 ? (
              <ul className="dash-list-clean">
                {recent.data.items.map((item) => (
                  <li key={item.id}>
                    <div className="row" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
                      <Link
                        to={`${role === 'reviewer' ? '/reviews' : '/investigations'}/${encodeURIComponent(item.id)}`}
                        className="conn-mono"
                        style={{ fontWeight: 600 }}
                      >
                        {t('apiInvestigations.caseLabel')} {item.id.slice(0, 8)}
                      </Link>
                      <small>{t('dashSimple.complaintNum', { id: item.complaintId })}</small>
                    </div>
                    <div className="row" style={{ gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span
                        className="conn-badge"
                        style={{ ['--tone' as string]: statusTone(item.status) }}
                      >
                        {t('apiInvestigations.statuses.' + item.status, {
                          defaultValue: humanizeEnumKey(item.status),
                        })}
                      </span>
                      <span
                        className="conn-badge"
                        style={{ ['--tone' as string]: statusTone(item.reviewStatus) }}
                      >
                        {humanizeEnumKey(item.reviewStatus)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Alert tone="info">{t('dashSimple.noRecentCases')}</Alert>
            )
          )}
        </Card>
      )}
    </div>
  )
}
