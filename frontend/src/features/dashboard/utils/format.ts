import type { TFunction } from 'i18next'
import type {
  DashboardFilter,
  InvestigationScope,
  RiskLevel,
} from '../../../types/domain/models'

export const IST_TIMEZONE = 'Asia/Kolkata'

export function localeCode(lang: string): string {
  return lang.startsWith('ta') ? 'ta-IN' : 'en-IN'
}

export function formatNumber(value: number, lang: string): string {
  return new Intl.NumberFormat(localeCode(lang)).format(value)
}

export function formatPercent(part: number, total: number, lang: string): string {
  if (total <= 0) return '0%'
  return new Intl.NumberFormat(localeCode(lang), {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(part / total)
}

export function formatIstDate(isoOrDate: string | Date, lang: string): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(localeCode(lang), {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatIstDateKey(dateKey: string, lang: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey
  const [y, m, d] = dateKey.split('-').map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d, 6, 30))
  return new Intl.DateTimeFormat(localeCode(lang), {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
  }).format(utc)
}

export function formatIstDateTime(isoOrDate: string | Date, lang: string): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(localeCode(lang), {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatIstTime(isoOrDate: string | Date, lang: string): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(localeCode(lang), {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatScope(scope: InvestigationScope): string {
  return scope.kind === 'complaint' ? scope.complaintId : scope.clusterId
}

export function defaultDashboardFilter(): DashboardFilter {
  return {
    datePreset: 'all',
    fromDate: '',
    toDate: '',
    district: '',
    category: '',
    investigationStatus: '',
  }
}

export function countActiveFilters(filter: DashboardFilter): number {
  let count = 0
  if (filter.datePreset && filter.datePreset !== 'all') count++
  if (filter.district) count++
  if (filter.category) count++
  if (filter.investigationStatus) count++
  return count
}

export function validateCustomDateRange(
  fromDate?: string,
  toDate?: string,
): 'invalidDate' | 'invalidRange' | null {
  const check = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const [y, m, d] = value.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d))
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    )
  }
  const from = fromDate?.trim() ?? ''
  const to = toDate?.trim() ?? ''
  if (from && !check(from)) return 'invalidDate'
  if (to && !check(to)) return 'invalidDate'
  if (from && to && from > to) return 'invalidRange'
  return null
}

export function statusTone(status: string): string {
  switch (status) {
    case 'completed':
    case 'approved':
    case 'verified':
    case 'available':
    case 'success':
    case 'extracted':
    case 'low':
      return 'var(--success)'
    case 'running':
    case 'queued':
    case 'unchecked':
      return 'var(--info)'
    case 'partial':
    case 'pending':
    case 'returned':
    case 'timeout':
    case 'medium':
      return 'var(--warning)'
    case 'failed':
    case 'modified':
    case 'unavailable':
    case 'denied':
    case 'critical':
      return 'var(--error)'
    case 'high':
      return 'var(--high)'
    default:
      return 'var(--muted)'
  }
}

export function riskLabel(level: RiskLevel | 'unassessed' | null, t: TFunction): string {
  if (!level || level === 'unassessed') return t('dashboard.statuses.unassessed')
  return t(level)
}

export function statusLabel(status: string, t: TFunction): string {
  return t('dashboard.statuses.' + status, { defaultValue: status })
}

export function categoryLabel(category: string, t: TFunction): string {
  return t('dashboard.categories.' + category, { defaultValue: category })
}

export function indicatorTypeLabel(type: string, t: TFunction): string {
  return t('dashboard.indicatorTypes.' + type, { defaultValue: type })
}

export function serviceLabel(id: string, t: TFunction): string {
  return t('dashboard.services.' + id, { defaultValue: id })
}

export function toSortedEntries(
  record: Record<string, number>,
  order: 'value-desc' | 'key-asc' = 'value-desc',
): [string, number][] {
  const entries = Object.entries(record)
  if (order === 'key-asc') return entries.sort(([a], [b]) => a.localeCompare(b))
  return entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}
