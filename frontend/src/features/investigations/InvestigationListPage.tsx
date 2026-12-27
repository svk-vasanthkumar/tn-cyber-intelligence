import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  CheckCircle2,
  Clock3,
  FileSearch,
  FolderSearch,
  RefreshCw,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type {
  InvestigationOverviewItem,
  InvestigationStatus,
  RiskLevel,
} from '../../types/domain/models'
import { toIstDateKey } from '../../services/mock/dashboard'
import { useAuth } from '../../store/auth'
import { usePermission } from '../../hooks/usePermission'
import { Button, Checkbox, Input, SearchInput, Select } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  RiskBadge,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader, Pagination } from '../../components/ui/Navigation'
import { DashboardStatCard } from '../dashboard/components/DashboardStatCard'
import {
  formatIstDateTime,
  formatNumber,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import '../../styles/investigations.css'

const statusList: InvestigationStatus[] = [
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
]
const riskLevels: RiskLevel[] = ['low', 'medium', 'high', 'critical']
const pageSizes = [10, 25, 50] as const

type SortKey = 'newest' | 'oldest' | 'id_asc' | 'status' | 'updated'

export function InvestigationListPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const canCreate = usePermission('investigate')
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('q') ?? ''
  const statusFilter = searchParams.get('status') ?? ''
  const sourceFilter = searchParams.get('source') ?? ''
  const ownerFilter = searchParams.get('owner') ?? ''
  const mineOnly = searchParams.get('mine') === '1'
  const riskPresence = searchParams.get('risk') ?? ''
  const riskLevel = searchParams.get('level') ?? ''
  const fromDate = searchParams.get('from') ?? ''
  const toDate = searchParams.get('to') ?? ''
  const sort = (searchParams.get('sort') as SortKey | null) ?? 'newest'
  const rawSize = Number(searchParams.get('size') ?? '10')
  const pageSize = pageSizes.includes(rawSize as 10 | 25 | 50) ? rawSize : 10
  const rawPage = Number(searchParams.get('page') ?? '1')
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [items, setItems] = useState<InvestigationOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    void services.investigations.overview().then(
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

  const owners = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of items ?? []) {
      map.set(item.investigation.investigatorId, item.ownerName)
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]))
  }, [items])

  const stats = useMemo(() => {
    const all = items ?? []
    const byStatus = (s: InvestigationStatus) =>
      all.filter((item) => item.investigation.status === s).length
    return {
      total: all.length,
      queued: byStatus('queued'),
      running: byStatus('running'),
      completed: byStatus('completed'),
      partial: byStatus('partial'),
      failed: byStatus('failed'),
      cancelled: byStatus('cancelled'),
      mine: officer
        ? all.filter((i) => i.investigation.investigatorId === officer.id).length
        : 0,
    }
  }, [items, officer])

  const filtered = useMemo(() => {
    if (!items) return []
    const needle = search.trim().toLowerCase()
    const rows = items.filter((item) => {
      const inv = item.investigation
      if (statusFilter && inv.status !== statusFilter) return false
      if (sourceFilter && inv.scope.kind !== sourceFilter) return false
      if (mineOnly && officer && inv.investigatorId !== officer.id) return false
      if (ownerFilter && inv.investigatorId !== ownerFilter) return false
      if (riskPresence === 'yes' && item.riskLevel === null) return false
      if (riskPresence === 'no' && item.riskLevel !== null) return false
      if (riskLevel && item.riskLevel !== riskLevel) return false
      if (fromDate || toDate) {
        const key = toIstDateKey(inv.createdAt)
        if (fromDate && key < fromDate) return false
        if (toDate && key > toDate) return false
      }
      if (needle) {
        const haystack = [
          inv.id,
          inv.title ?? '',
          item.sourceReference,
          item.ownerName,
          inv.scope.kind === 'complaint'
            ? inv.scope.complaintId
            : inv.scope.clusterId,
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
          return a.investigation.createdAt.localeCompare(
            b.investigation.createdAt,
          )
        case 'id_asc':
          return a.investigation.id.localeCompare(b.investigation.id)
        case 'status':
          return (
            a.investigation.status.localeCompare(b.investigation.status) ||
            b.investigation.createdAt.localeCompare(a.investigation.createdAt)
          )
        case 'updated':
          return b.investigation.updatedAt.localeCompare(
            a.investigation.updatedAt,
          )
        case 'newest':
        default:
          return b.investigation.createdAt.localeCompare(
            a.investigation.createdAt,
          )
      }
    })
  }, [
    items,
    search,
    statusFilter,
    sourceFilter,
    mineOnly,
    ownerFilter,
    riskPresence,
    riskLevel,
    fromDate,
    toDate,
    sort,
    officer,
  ])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const pageRows = filtered.slice(startIdx, startIdx + pageSize)
  const hasFilters = Boolean(
    search ||
      statusFilter ||
      sourceFilter ||
      mineOnly ||
      ownerFilter ||
      riskPresence ||
      riskLevel ||
      fromDate ||
      toDate,
  )

  return (
    <div className="inv-root">
      <div className="inv-header">
        <div className="inv-header-text">
          <PageHeader
            title={t('shell.investigations')}
            description={t('shell.investigationsDescription')}
          />
        </div>
        <div className="inv-header-actions">
          <Button
            tone="outline"
            disabled={loading}
            onClick={() => {
              setLoading(true)
              setRefreshTick((tick) => tick + 1)
            }}
          >
            <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />
            {t('investigations.refresh')}
          </Button>
          {canCreate && (
            <Link className="btn primary" to="/investigations/new">
              <FileSearch aria-hidden="true" />
              {t('investigations.createAction')}
            </Link>
          )}
        </div>
      </div>

      <Alert tone="info">{t('investigations.prototypeBanner')}</Alert>

      <div className="inv-stats">
        <DashboardStatCard
          label={t('investigations.stats.total')}
          value={items ? stats.total : null}
          icon={FolderSearch}
        />
        <DashboardStatCard
          label={t('investigations.stats.queued')}
          value={items ? stats.queued : null}
          icon={Clock3}
          accent="primary"
        />
        <DashboardStatCard
          label={t('investigations.stats.running')}
          value={items ? stats.running : null}
          icon={Clock3}
          accent="gold"
        />
        <DashboardStatCard
          label={t('investigations.stats.completed')}
          value={items ? stats.completed : null}
          icon={CheckCircle2}
          accent="success"
        />
        <DashboardStatCard
          label={t('investigations.stats.partial')}
          value={items ? stats.partial : null}
          icon={Clock3}
          accent="warning"
        />
        <DashboardStatCard
          label={t('investigations.stats.failed')}
          value={items ? stats.failed : null}
          icon={XCircle}
          accent={stats.failed > 0 ? 'error' : 'primary'}
        />
        <DashboardStatCard
          label={t('investigations.stats.cancelled')}
          value={items ? stats.cancelled : null}
          icon={XCircle}
        />
        <DashboardStatCard
          label={t('investigations.stats.mine')}
          value={items ? stats.mine : null}
          icon={UserCheck}
          accent="maroon"
        />
      </div>

      <Card className="inv-panel">
        <div className="inv-filters-top">
          <SearchInput
            label={t('investigations.filters.search')}
            value={search}
            onValue={(value) => updateParams({ q: value })}
          />
          <Select
            label={t('investigations.filters.sort')}
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value }, false)}
          >
            <option value="newest">{t('investigations.filters.sortNewest')}</option>
            <option value="oldest">{t('investigations.filters.sortOldest')}</option>
            <option value="id_asc">{t('investigations.filters.sortIdAsc')}</option>
            <option value="status">{t('investigations.filters.sortStatus')}</option>
            <option value="updated">{t('investigations.filters.sortUpdated')}</option>
          </Select>
        </div>

        <div className="inv-filters-grid">
          <Select
            label={t('investigations.filters.status')}
            value={statusFilter}
            onChange={(e) => updateParams({ status: e.target.value })}
          >
            <option value="">{t('investigations.filters.allStatuses')}</option>
            {statusList.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s, t)}
              </option>
            ))}
          </Select>

          <Select
            label={t('investigations.filters.sourceType')}
            value={sourceFilter}
            onChange={(e) => updateParams({ source: e.target.value })}
          >
            <option value="">{t('investigations.filters.allSources')}</option>
            <option value="complaint">
              {t('investigations.filters.complaint')}
            </option>
            <option value="cluster">
              {t('investigations.filters.cluster')}
            </option>
          </Select>

          <Select
            label={t('investigations.filters.owner')}
            value={ownerFilter}
            onChange={(e) => updateParams({ owner: e.target.value })}
          >
            <option value="">{t('investigations.filters.allOwners')}</option>
            {owners.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>

          <Select
            label={t('investigations.filters.riskPresence')}
            value={riskPresence}
            onChange={(e) => updateParams({ risk: e.target.value })}
          >
            <option value="">{t('investigations.filters.allRisk')}</option>
            <option value="yes">{t('investigations.filters.assessed')}</option>
            <option value="no">{t('investigations.filters.unassessed')}</option>
          </Select>

          <Select
            label={t('investigations.filters.riskLevel')}
            value={riskLevel}
            onChange={(e) => updateParams({ level: e.target.value })}
          >
            <option value="">
              {t('investigations.filters.allRiskLevels')}
            </option>
            {riskLevels.map((lvl) => (
              <option key={lvl} value={lvl}>
                {t(lvl)}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            label={t('investigations.filters.fromDate')}
            value={fromDate}
            onChange={(e) => updateParams({ from: e.target.value })}
          />

          <Input
            type="date"
            label={t('investigations.filters.toDate')}
            value={toDate}
            onChange={(e) => updateParams({ to: e.target.value })}
          />
        </div>

        <div className="inv-filters-foot">
          <div className="row">
            <Checkbox
              checked={mineOnly}
              label={t('investigations.filters.mineOnly')}
              onChange={(e) =>
                updateParams({ mine: e.target.checked ? '1' : '' })
              }
            />
            <small>
              {filtered.length > 0
                ? t('investigations.filters.showing', {
                    from: formatNumber(startIdx + 1, i18n.language),
                    to: formatNumber(
                      Math.min(startIdx + pageSize, filtered.length),
                      i18n.language,
                    ),
                    total: formatNumber(filtered.length, i18n.language),
                  })
                : formatNumber(0, i18n.language)}
            </small>
          </div>
          <Button
            tone="outline"
            disabled={!hasFilters}
            onClick={clearFilters}
          >
            <X aria-hidden="true" />
            {t('investigations.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="inv-panel">
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="inv-panel">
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
        <Card className="inv-panel">
          <EmptyState title={t('investigations.zero')}>
            {canCreate && (
              <Link className="btn primary" to="/investigations/new">
                {t('investigations.createAction')}
              </Link>
            )}
          </EmptyState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="inv-panel">
          <EmptyState title={t('investigations.empty')}>
            <Button tone="outline" onClick={clearFilters}>
              {t('investigations.filters.clear')}
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <Card className="inv-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.investigations')}
            tabIndex={0}
          >
            <table className="inv-table">
              <thead>
                <tr>
                  <th scope="col">{t('investigations.columns.id')}</th>
                  <th scope="col">{t('investigations.columns.sourceType')}</th>
                  <th scope="col">{t('investigations.columns.sourceRef')}</th>
                  <th scope="col">{t('investigations.columns.owner')}</th>
                  <th scope="col">{t('investigations.columns.status')}</th>
                  <th scope="col" className="inv-num">
                    {t('investigations.columns.progress')}
                  </th>
                  <th scope="col">{t('investigations.columns.risk')}</th>
                  <th scope="col">{t('investigations.columns.createdAt')}</th>
                  <th scope="col">{t('investigations.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => {
                  const inv = item.investigation
                  const detailUrl = `/investigations/${encodeURIComponent(inv.id)}`
                  return (
                    <tr key={inv.id}>
                      <td className="inv-mono">
                        <Link
                          to={detailUrl}
                          state={{ listQuery: searchParams.toString() }}
                        >
                          {inv.id}
                        </Link>
                        {inv.title && (
                          <div>
                            <small>{inv.title}</small>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="inv-badge">
                          {t(
                            inv.scope.kind === 'complaint'
                              ? 'investigations.filters.complaint'
                              : 'investigations.filters.cluster',
                          )}
                        </span>
                      </td>
                      <td className="inv-mono">{item.sourceReference}</td>
                      <td>{item.ownerName}</td>
                      <td>
                        <span
                          className="inv-badge"
                          style={{ ['--tone' as string]: statusTone(inv.status) }}
                        >
                          {statusLabel(inv.status, t)}
                        </span>
                      </td>
                      <td className="inv-num">
                        {item.totalAgents > 0
                          ? `${item.completedAgents}/${item.totalAgents}`
                          : '0/0'}
                      </td>
                      <td>
                        {item.riskLevel ? (
                          <RiskBadge risk={item.riskLevel} />
                        ) : (
                          <span>{t('investigations.notAssessed')}</span>
                        )}
                      </td>
                      <td>{formatIstDateTime(inv.createdAt, i18n.language)}</td>
                      <td>
                        <div className="row">
                          <Link
                            to={detailUrl}
                            state={{ listQuery: searchParams.toString() }}
                          >
                            {t('complaints.viewDetails')}
                          </Link>
                          <Link
                            to={`/investigations/agents?investigationId=${encodeURIComponent(inv.id)}`}
                          >
                            {t('agents.openMonitor')}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="inv-table-foot">
            <label className="inv-page-size">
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
    </div>
  )
}
