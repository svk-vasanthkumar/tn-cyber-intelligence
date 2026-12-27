import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  ClipboardList,
  Clock3,
  FilePlus,
  FileUp,
  Fingerprint,
  FolderSearch,
  RefreshCw,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import {
  categories,
  type ComplaintOverviewItem,
} from '../../../types/domain/models'
import { usePermission } from '../../../hooks/usePermission'
import { toIstDateKey } from '../../../services/mock/dashboard'
import { Button, Input, SearchInput, Select } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import { DashboardStatCard } from '../dashboard/components/DashboardStatCard'
import {
  categoryLabel,
  formatIstDateTime,
  formatNumber,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import '../../styles/complaints.css'

type SortKey = 'newest' | 'oldest' | 'ref_asc' | 'ref_desc' | 'category'
const validSorts = new Set<SortKey>([
  'newest',
  'oldest',
  'ref_asc',
  'ref_desc',
  'category',
])
const validPageSizes = [10, 25, 50] as const

export function ComplaintListPage() {
  const { t, i18n } = useTranslation()
  const canMutate = usePermission('investigate')
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('q') ?? ''
  const district = searchParams.get('district') ?? ''
  const category = searchParams.get('category') ?? ''
  const status = searchParams.get('status') ?? ''
  const extraction = searchParams.get('extraction') ?? ''
  const investigation = searchParams.get('investigation') ?? ''
  const fromDate = searchParams.get('from') ?? ''
  const toDate = searchParams.get('to') ?? ''
  const rawSort = searchParams.get('sort') as SortKey | null
  const sort: SortKey = rawSort && validSorts.has(rawSort) ? rawSort : 'newest'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = validPageSizes.includes(rawSize as 10 | 25 | 50)
    ? rawSize
    : 10
  const rawPage = Number(searchParams.get('page') ?? '1')
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [items, setItems] = useState<ComplaintOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)

  const rangeInvalid = Boolean(fromDate && toDate && fromDate > toDate)

  useEffect(() => {
    let cancelled = false
    void services.complaints.overview().then(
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

  function clearAllFilters() {
    setSearchParams({}, { replace: true })
  }

  const availableDistricts = useMemo(() => {
    const set = new Set((items ?? []).map((row) => row.complaint.district))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [items])

  const filtered = useMemo(() => {
    if (!items || rangeInvalid) return []
    const needle = search.trim().toLowerCase()
    const rows = items.filter((item) => {
      const c = item.complaint
      if (district && c.district !== district) return false
      if (category) {
        if (category === 'unclassified') {
          if (c.category !== null) return false
        } else if (c.category !== category) {
          return false
        }
      }
      if (status && c.status !== status) return false
      if (extraction === 'has' && item.indicatorCount === 0) return false
      if (extraction === 'none' && item.indicatorCount > 0) return false
      if (investigation === 'has' && item.investigationCount === 0) return false
      if (investigation === 'none' && item.investigationCount > 0) return false
      if (fromDate || toDate) {
        const key = toIstDateKey(c.createdAt)
        if (fromDate && key < fromDate) return false
        if (toDate && key > toDate) return false
      }
      if (needle) {
        const catText = c.category ? categoryLabel(c.category, t).toLowerCase() : ''
        const haystack = [
          c.reference,
          c.district,
          c.category ?? '',
          catText,
          c.description,
          c.source,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(needle)) return false
      }
      return true
    })

    return [...rows].sort((a, b) => {
      switch (sort) {
        case 'oldest':
          return (
            a.complaint.createdAt.localeCompare(b.complaint.createdAt) ||
            a.complaint.reference.localeCompare(b.complaint.reference)
          )
        case 'ref_asc':
          return a.complaint.reference.localeCompare(b.complaint.reference)
        case 'ref_desc':
          return b.complaint.reference.localeCompare(a.complaint.reference)
        case 'category':
          return (
            (a.complaint.category ?? 'zzz').localeCompare(
              b.complaint.category ?? 'zzz',
            ) || b.complaint.createdAt.localeCompare(a.complaint.createdAt)
          )
        case 'newest':
        default:
          return (
            b.complaint.createdAt.localeCompare(a.complaint.createdAt) ||
            b.complaint.reference.localeCompare(a.complaint.reference)
          )
      }
    })
  }, [
    items,
    search,
    district,
    category,
    status,
    extraction,
    investigation,
    fromDate,
    toDate,
    rangeInvalid,
    sort,
    t,
  ])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const pageRows = filtered.slice(startIdx, startIdx + pageSize)
  const hasActiveFilters = Boolean(
    search ||
      district ||
      category ||
      status ||
      extraction ||
      investigation ||
      fromDate ||
      toDate,
  )

  const summaryStats = useMemo(() => {
    const all = items ?? []
    return {
      total: all.length,
      pending: all.filter((item) => item.complaint.status === 'pending').length,
      extracted: all.filter((item) => item.complaint.status === 'extracted')
        .length,
      linked: all.filter((item) => item.investigationCount > 0).length,
    }
  }, [items])

  const listQueryString = searchParams.toString()

  return (
    <div className="cmp-root">
      <div className="cmp-header">
        <div className="cmp-header-text">
          <PageHeader
            title={t('shell.complaints')}
            description={t('shell.complaintsDescription')}
          />
        </div>
        <div className="cmp-header-actions">
          <Button
            tone="outline"
            onClick={() => {
              setLoading(true)
              setRefreshTick((tick) => tick + 1)
            }}
            disabled={loading}
          >
            <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {canMutate && (
            <>
              <Link className="btn outline" to="/complaints/import">
                <FileUp aria-hidden="true" />
                {t('complaints.bulkImport')}
              </Link>
              <Link className="btn primary" to="/complaints/new">
                <FilePlus aria-hidden="true" />
                {t('complaints.newComplaint')}
              </Link>
            </>
          )}
        </div>
      </div>

      <Alert tone="info">{t('complaints.prototypeBanner')}</Alert>

      <div className="cmp-stats">
        <DashboardStatCard
          label={t('complaints.stats.total')}
          value={items ? summaryStats.total : null}
          icon={ClipboardList}
        />
        <DashboardStatCard
          label={t('complaints.stats.pending')}
          value={items ? summaryStats.pending : null}
          icon={Clock3}
          accent={summaryStats.pending > 0 ? 'warning' : 'primary'}
        />
        <DashboardStatCard
          label={t('complaints.stats.extracted')}
          value={items ? summaryStats.extracted : null}
          icon={Fingerprint}
          accent="success"
        />
        <DashboardStatCard
          label={t('complaints.stats.linkedInvestigations')}
          value={items ? summaryStats.linked : null}
          icon={FolderSearch}
          accent="maroon"
        />
      </div>

      <Card className="cmp-panel">
        <div className="cmp-filters-top">
          <SearchInput
            label={t('complaints.filters.search')}
            value={search}
            onValue={(value) => updateParams({ q: value })}
          />
          <Select
            label={t('complaints.filters.sort')}
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value }, false)}
          >
            <option value="newest">{t('complaints.filters.sortNewest')}</option>
            <option value="oldest">{t('complaints.filters.sortOldest')}</option>
            <option value="ref_asc">{t('complaints.filters.sortRefAsc')}</option>
            <option value="ref_desc">
              {t('complaints.filters.sortRefDesc')}
            </option>
            <option value="category">
              {t('complaints.filters.sortCategory')}
            </option>
          </Select>
        </div>

        <div className="cmp-filters-grid">
          <Select
            label={t('complaints.filters.district')}
            value={district}
            onChange={(e) => updateParams({ district: e.target.value })}
          >
            <option value="">{t('complaints.filters.allDistricts')}</option>
            {availableDistricts.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>

          <Select
            label={t('complaints.filters.category')}
            value={category}
            onChange={(e) => updateParams({ category: e.target.value })}
          >
            <option value="">{t('complaints.filters.allCategories')}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabel(cat, t)}
              </option>
            ))}
            <option value="unclassified">
              {categoryLabel('unclassified', t)}
            </option>
          </Select>

          <Select
            label={t('complaints.filters.status')}
            value={status}
            onChange={(e) => updateParams({ status: e.target.value })}
          >
            <option value="">{t('complaints.filters.allStatuses')}</option>
            <option value="pending">{statusLabel('pending', t)}</option>
            <option value="extracted">{statusLabel('extracted', t)}</option>
          </Select>

          <Select
            label={t('complaints.filters.extraction')}
            value={extraction}
            onChange={(e) => updateParams({ extraction: e.target.value })}
          >
            <option value="">{t('complaints.filters.allExtraction')}</option>
            <option value="has">{t('complaints.filters.hasIndicators')}</option>
            <option value="none">{t('complaints.filters.noIndicators')}</option>
          </Select>

          <Select
            label={t('complaints.filters.investigation')}
            value={investigation}
            onChange={(e) => updateParams({ investigation: e.target.value })}
          >
            <option value="">
              {t('complaints.filters.allInvestigations')}
            </option>
            <option value="has">
              {t('complaints.filters.hasInvestigation')}
            </option>
            <option value="none">
              {t('complaints.filters.noInvestigation')}
            </option>
          </Select>

          <Input
            type="date"
            label={t('complaints.filters.fromDate')}
            value={fromDate}
            onChange={(e) => updateParams({ from: e.target.value })}
          />

          <Input
            type="date"
            label={t('complaints.filters.toDate')}
            value={toDate}
            onChange={(e) => updateParams({ to: e.target.value })}
          />
        </div>

        {rangeInvalid && (
          <Alert tone="error">{t('complaints.filters.invalidRange')}</Alert>
        )}

        <div className="cmp-filters-foot">
          <small>
            {filtered.length > 0
              ? t('complaints.filters.showing', {
                  from: formatNumber(startIdx + 1, i18n.language),
                  to: formatNumber(
                    Math.min(startIdx + pageSize, filtered.length),
                    i18n.language,
                  ),
                  total: formatNumber(filtered.length, i18n.language),
                })
              : formatNumber(0, i18n.language)}
          </small>
          <Button
            tone="outline"
            onClick={clearAllFilters}
            disabled={!hasActiveFilters}
          >
            <X aria-hidden="true" />
            {t('complaints.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="cmp-panel">
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="cmp-panel">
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
      ) : (items?.length ?? 0) === 0 ? (
        <Card className="cmp-panel">
          <EmptyState title={t('complaints.empty.zeroTitle')}>
            <p>{t('complaints.empty.zeroHelp')}</p>
            {canMutate && (
              <div className="row">
                <Link className="btn primary" to="/complaints/new">
                  {t('complaints.newComplaint')}
                </Link>
                <Link className="btn outline" to="/complaints/import">
                  {t('complaints.bulkImport')}
                </Link>
              </div>
            )}
          </EmptyState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="cmp-panel">
          <EmptyState title={t('complaints.empty.listTitle')}>
            <p>{t('complaints.empty.listHelp')}</p>
            <Button tone="outline" onClick={clearAllFilters}>
              {t('complaints.filters.clear')}
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <Card className="cmp-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.complaints')}
            tabIndex={0}
          >
            <table className="cmp-table">
              <thead>
                <tr>
                  <th scope="col">{t('complaints.columns.reference')}</th>
                  <th scope="col">{t('complaints.columns.createdAt')}</th>
                  <th scope="col">{t('complaints.columns.district')}</th>
                  <th scope="col">{t('complaints.columns.category')}</th>
                  <th scope="col">{t('complaints.columns.status')}</th>
                  <th scope="col" className="cmp-num">
                    {t('complaints.columns.indicators')}
                  </th>
                  <th scope="col" className="cmp-num">
                    {t('complaints.columns.investigations')}
                  </th>
                  <th scope="col">{t('complaints.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => {
                  const c = item.complaint
                  const detailPath = `/complaints/${encodeURIComponent(c.id)}`
                  return (
                    <tr key={c.id}>
                      <td className="cmp-mono">
                        <Link
                          to={detailPath}
                          state={{ listQuery: listQueryString }}
                        >
                          {c.reference}
                        </Link>
                      </td>
                      <td>{formatIstDateTime(c.createdAt, i18n.language)}</td>
                      <td>{c.district}</td>
                      <td>{categoryLabel(c.category ?? 'unclassified', t)}</td>
                      <td>
                        <span
                          className="cmp-badge"
                          style={{ ['--tone' as string]: statusTone(c.status) }}
                        >
                          {statusLabel(c.status, t)}
                        </span>
                      </td>
                      <td className="cmp-num">
                        {formatNumber(item.indicatorCount, i18n.language)}
                      </td>
                      <td className="cmp-num">
                        {formatNumber(item.investigationCount, i18n.language)}
                      </td>
                      <td>
                        <div className="cmp-link-row">
                          <Link
                            to={detailPath}
                            state={{ listQuery: listQueryString }}
                          >
                            {t('complaints.viewDetails')}
                          </Link>
                          {canMutate && (
                            <Link
                              to={`${detailPath}/edit`}
                              state={{ listQuery: listQueryString }}
                            >
                              {t('complaints.edit')}
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="cmp-table-foot">
            <label className="cmp-page-size">
              <span>{t('complaints.filters.pageSize')}</span>
              <select
                value={pageSize}
                onChange={(e) => updateParams({ size: e.target.value })}
              >
                {validPageSizes.map((size) => (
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
    </div>
  )
}
