import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Download,
  Fingerprint,
  Layers,
  RefreshCw,
  Share2,
  TrendingUp,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type {
  IndicatorOverviewItem,
  IndicatorType,
} from '../../../types/domain/models'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import { toIstDateKey } from '../../../services/mock/dashboard'
import { useAuth } from '../../../store/auth'
import { Button, Input, SearchInput, Select } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import { Toast } from '../../../components/ui/Overlays'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import {
  formatIstDateTime,
  formatNumber,
  indicatorTypeLabel,
} from '../../dashboard/utils/format'
import { downloadIndicatorsCsv } from '../utils/export'
import '../../../styles/intelligence.css'

const indicatorTypes: IndicatorType[] = [
  'url',
  'domain',
  'ip_address',
  'email',
  'phone',
  'upi',
  'ethereum_candidate',
  'bitcoin_candidate',
  'social_profile',
  'messaging_link',
]

type SortKey = 'complaints_desc' | 'occurrences_desc' | 'value_asc' | 'type_asc' | 'recent'
const validSorts = new Set<SortKey>([
  'complaints_desc',
  'occurrences_desc',
  'value_asc',
  'type_asc',
  'recent',
])
const pageSizes = [10, 25, 50] as const

export function IndicatorListPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('q') ?? ''
  const typeFilter = searchParams.get('type') ?? ''
  const sharingFilter = searchParams.get('sharing') ?? ''
  const clusterFilter = searchParams.get('cluster') ?? ''
  const districtFilter = searchParams.get('district') ?? ''
  const fromDate = searchParams.get('from') ?? ''
  const toDate = searchParams.get('to') ?? ''
  const rawSort = searchParams.get('sort') as SortKey | null
  const sort: SortKey =
    rawSort && validSorts.has(rawSort) ? rawSort : 'complaints_desc'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = pageSizes.includes(rawSize as 10 | 25 | 50) ? rawSize : 10
  const rawPage = Number(searchParams.get('page') ?? '1')
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [items, setItems] = useState<IndicatorOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void services.indicators.overview().then(
      (rows) => {
        if (cancelled) return
        setItems(rows)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [revision, refreshTick])

  function updateParams(patch: Record<string, string>, resetPage = true) {
    const next = new URLSearchParams(searchParams)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (resetPage) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  function clearFilters() {
    setSearchParams({}, { replace: true })
  }

  const availableDistricts = useMemo(() => {
    const set = new Set<string>()
    for (const item of items ?? []) {
      for (const d of item.districts) set.add(d)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [items])

  const filtered = useMemo(() => {
    if (!items) return []
    const needle = search.trim().toLowerCase()
    const rows = items.filter((item) => {
      if (typeFilter && item.indicator.type !== typeFilter) return false
      if (sharingFilter === 'shared' && !item.isShared) return false
      if (sharingFilter === 'single' && item.isShared) return false
      if (clusterFilter === 'yes' && item.clusterIds.length === 0) return false
      if (clusterFilter === 'no' && item.clusterIds.length > 0) return false
      if (districtFilter && !item.districts.includes(districtFilter)) return false
      if (fromDate && item.lastSeenAt) {
        if (toIstDateKey(item.lastSeenAt) < fromDate) return false
      }
      if (toDate && item.firstSeenAt) {
        if (toIstDateKey(item.firstSeenAt) > toDate) return false
      }
      if (needle) {
        const defanged = defangIndicator(item.indicator.normalized).toLowerCase()
        const haystack = [
          item.indicator.id,
          item.indicator.normalized,
          defanged,
          item.indicator.type,
          ...item.complaintReferences,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(needle)) return false
      }
      return true
    })

    return [...rows].sort((a, b) => {
      switch (sort) {
        case 'occurrences_desc':
          return (
            b.occurrenceCount - a.occurrenceCount ||
            a.indicator.normalized.localeCompare(b.indicator.normalized)
          )
        case 'value_asc':
          return a.indicator.normalized.localeCompare(b.indicator.normalized)
        case 'type_asc':
          return (
            a.indicator.type.localeCompare(b.indicator.type) ||
            a.indicator.normalized.localeCompare(b.indicator.normalized)
          )
        case 'recent':
          return (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '')
        case 'complaints_desc':
        default:
          return (
            b.complaintCount - a.complaintCount ||
            b.occurrenceCount - a.occurrenceCount ||
            a.indicator.normalized.localeCompare(b.indicator.normalized)
          )
      }
    })
  }, [
    items,
    search,
    typeFilter,
    sharingFilter,
    clusterFilter,
    districtFilter,
    fromDate,
    toDate,
    sort,
  ])

  const stats = useMemo(() => {
    const all = items ?? []
    return {
      canonical: all.length,
      occurrences: all.reduce((sum, item) => sum + item.occurrenceCount, 0),
      shared: all.filter((item) => item.isShared).length,
      clustered: all.filter((item) => item.clusterIds.length > 0).length,
    }
  }, [items])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const pageRows = filtered.slice(startIdx, startIdx + pageSize)
  const hasFilters = Boolean(
    search ||
      typeFilter ||
      sharingFilter ||
      clusterFilter ||
      districtFilter ||
      fromDate ||
      toDate,
  )

  async function handleExport() {
    downloadIndicatorsCsv(filtered)
    if (officer) {
      await services.correlation
        .logExport('indicators_csv', filtered.length, { officerId: officer.id })
        .catch(() => undefined)
    }
    setToast(t('intelligence.exportCsv') + ' (' + filtered.length + ')')
  }

  return (
    <div className="intel-root">
      <div className="intel-header">
        <div className="intel-header-text">
          <PageHeader
            title={t('shell.indicators')}
            description={t('shell.indicatorsDescription')}
          />
        </div>
        <div className="intel-header-actions">
          <Button
            tone="outline"
            onClick={() => {
              setLoading(true)
              setRefreshTick((tick) => tick + 1)
            }}
            disabled={loading}
          >
            <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />
            {t('intelligence.refresh')}
          </Button>
          <Button
            tone="outline"
            disabled={filtered.length === 0}
            onClick={() => void handleExport()}
          >
            <Download aria-hidden="true" />
            {t('intelligence.exportCsv')}
          </Button>
        </div>
      </div>

      <Alert tone="info">
        {t('intelligence.prototypeBanner')} {t('intelligence.defangNotice')}
      </Alert>

      <div className="intel-stats">
        <DashboardStatCard
          label={t('intelligence.indicators.stats.canonical')}
          value={items ? stats.canonical : null}
          icon={Fingerprint}
        />
        <DashboardStatCard
          label={t('intelligence.indicators.stats.occurrences')}
          value={items ? stats.occurrences : null}
          icon={TrendingUp}
          accent="gold"
        />
        <DashboardStatCard
          label={t('intelligence.indicators.stats.shared')}
          value={items ? stats.shared : null}
          icon={Share2}
          accent="maroon"
        />
        <DashboardStatCard
          label={t('intelligence.indicators.stats.clustered')}
          value={items ? stats.clustered : null}
          icon={Layers}
          to="/intelligence/correlation"
        />
      </div>

      <small>{t('intelligence.indicators.semanticsNote')}</small>

      <Card className="intel-panel">
        <div className="intel-filters-top">
          <SearchInput
            label={t('intelligence.indicators.filters.search')}
            value={search}
            onValue={(value) => updateParams({ q: value })}
          />
          <Select
            label={t('intelligence.indicators.filters.sort')}
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value }, false)}
          >
            <option value="complaints_desc">
              {t('intelligence.indicators.filters.sortComplaintsDesc')}
            </option>
            <option value="occurrences_desc">
              {t('intelligence.indicators.filters.sortOccurrencesDesc')}
            </option>
            <option value="value_asc">
              {t('intelligence.indicators.filters.sortValueAsc')}
            </option>
            <option value="type_asc">
              {t('intelligence.indicators.filters.sortTypeAsc')}
            </option>
            <option value="recent">
              {t('intelligence.indicators.filters.sortRecent')}
            </option>
          </Select>
        </div>

        <div className="intel-filters-grid">
          <Select
            label={t('intelligence.indicators.filters.type')}
            value={typeFilter}
            onChange={(e) => updateParams({ type: e.target.value })}
          >
            <option value="">
              {t('intelligence.indicators.filters.allTypes')}
            </option>
            {indicatorTypes.map((type) => (
              <option key={type} value={type}>
                {indicatorTypeLabel(type, t)}
              </option>
            ))}
          </Select>

          <Select
            label={t('intelligence.indicators.filters.sharing')}
            value={sharingFilter}
            onChange={(e) => updateParams({ sharing: e.target.value })}
          >
            <option value="">
              {t('intelligence.indicators.filters.allSharing')}
            </option>
            <option value="shared">
              {t('intelligence.indicators.filters.sharedOnly')}
            </option>
            <option value="single">
              {t('intelligence.indicators.filters.singleOnly')}
            </option>
          </Select>

          <Select
            label={t('intelligence.indicators.filters.cluster')}
            value={clusterFilter}
            onChange={(e) => updateParams({ cluster: e.target.value })}
          >
            <option value="">
              {t('intelligence.indicators.filters.allClusters')}
            </option>
            <option value="yes">
              {t('intelligence.indicators.filters.clustered')}
            </option>
            <option value="no">
              {t('intelligence.indicators.filters.unclustered')}
            </option>
          </Select>

          <Select
            label={t('intelligence.indicators.filters.district')}
            value={districtFilter}
            onChange={(e) => updateParams({ district: e.target.value })}
          >
            <option value="">
              {t('intelligence.indicators.filters.allDistricts')}
            </option>
            {availableDistricts.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            label={t('intelligence.indicators.filters.fromDate')}
            value={fromDate}
            onChange={(e) => updateParams({ from: e.target.value })}
          />

          <Input
            type="date"
            label={t('intelligence.indicators.filters.toDate')}
            value={toDate}
            onChange={(e) => updateParams({ to: e.target.value })}
          />
        </div>

        <div className="intel-filters-foot">
          <small>
            {filtered.length > 0
              ? t('intelligence.indicators.filters.showing', {
                  from: formatNumber(startIdx + 1, i18n.language),
                  to: formatNumber(
                    Math.min(startIdx + pageSize, filtered.length),
                    i18n.language,
                  ),
                  total: formatNumber(filtered.length, i18n.language),
                })
              : formatNumber(0, i18n.language)}{' '}
            · {t('intelligence.exportFilteredNote')}
          </small>
          <Button
            tone="outline"
            disabled={!hasFilters}
            onClick={clearFilters}
          >
            <X aria-hidden="true" />
            {t('intelligence.indicators.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="intel-panel">
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="intel-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
            <Button
              tone="primary"
              onClick={() => {
                setLoading(true)
                setRefreshTick((tick) => tick + 1)
              }}
            >
              {t('retry')}
            </Button>
          </ErrorState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="intel-panel">
          <EmptyState title={t('intelligence.indicators.empty')}>
            {hasFilters && (
              <Button tone="outline" onClick={clearFilters}>
                {t('intelligence.indicators.filters.clear')}
              </Button>
            )}
          </EmptyState>
        </Card>
      ) : (
        <Card className="intel-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.indicators')}
            tabIndex={0}
          >
            <table className="intel-table">
              <thead>
                <tr>
                  <th scope="col">{t('intelligence.indicators.columns.type')}</th>
                  <th scope="col">{t('intelligence.indicators.columns.value')}</th>
                  <th scope="col" className="intel-num">
                    {t('intelligence.indicators.columns.complaints')}
                  </th>
                  <th scope="col" className="intel-num">
                    {t('intelligence.indicators.columns.occurrences')}
                  </th>
                  <th scope="col">
                    {t('intelligence.indicators.columns.firstSeen')}
                  </th>
                  <th scope="col">
                    {t('intelligence.indicators.columns.clusters')}
                  </th>
                  <th scope="col">
                    {t('intelligence.indicators.columns.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => {
                  const detailUrl = `/intelligence/indicators/${encodeURIComponent(item.indicator.id)}`
                  return (
                    <tr key={item.indicator.id}>
                      <td>
                        <span className="intel-badge">
                          {indicatorTypeLabel(item.indicator.type, t)}
                        </span>
                      </td>
                      <td>
                        <span className="intel-defanged">
                          {defangIndicator(item.indicator.normalized)}
                        </span>
                        {item.isHighFrequency && (
                          <span
                            className="intel-badge"
                            style={{
                              marginLeft: '0.35rem',
                              ['--tone' as string]: 'var(--warning)',
                            }}
                          >
                            {t('intelligence.highFrequencyBadge')}
                          </span>
                        )}
                      </td>
                      <td className="intel-num">
                        {formatNumber(item.complaintCount, i18n.language)}
                      </td>
                      <td className="intel-num">
                        {formatNumber(item.occurrenceCount, i18n.language)}
                      </td>
                      <td>
                        {item.firstSeenAt
                          ? formatIstDateTime(item.firstSeenAt, i18n.language)
                          : '—'}
                      </td>
                      <td>
                        {item.clusterIds.length > 0 ? (
                          <div className="intel-chips">
                            {item.clusterIds.slice(0, 2).map((cid) => (
                              <Link
                                key={cid}
                                className="intel-mono"
                                to={`/intelligence/correlation/${encodeURIComponent(cid)}`}
                              >
                                {cid}
                              </Link>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <div className="intel-link-row">
                          <Link
                            to={detailUrl}
                            state={{ listQuery: searchParams.toString() }}
                          >
                            {t('complaints.viewDetails')}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="intel-table-foot">
            <label className="intel-page-size">
              <span>{t('complaints.filters.pageSize')}</span>
              <select
                value={pageSize}
                onChange={(e) => updateParams({ size: e.target.value })}
              >
                {pageSizes.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <Pagination
              page={safePage}
              pages={totalPages}
              onPage={(nextPage) =>
                updateParams({ page: String(nextPage) }, false)
              }
            />
          </div>
        </Card>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
