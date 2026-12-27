import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  FolderSearch,
  Layers,
  Play,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type {
  ClusterOverviewItem,
  CorrelationRunSummary,
} from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { usePermission } from '../../../hooks/usePermission'
import { Button, SearchInput, Select } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { ConfirmDialog, Toast } from '../../../components/ui/Overlays'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import {
  formatIstDateTime,
  formatNumber,
  indicatorTypeLabel,
} from '../../dashboard/utils/format'
import '../../../styles/intelligence.css'

type SortKey = 'complaints_desc' | 'indicators_desc' | 'id_asc'

export function CorrelationPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const canCorrelate = usePermission('investigate')
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('q') ?? ''
  const districtFilter = searchParams.get('district') ?? ''
  const invFilter = searchParams.get('inv') ?? ''
  const sort = (searchParams.get('sort') as SortKey | null) ?? 'complaints_desc'

  const [items, setItems] = useState<ClusterOverviewItem[] | null>(null)
  const [sharedCount, setSharedCount] = useState<number>(0)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [lastRun, setLastRun] = useState<CorrelationRunSummary | null>(null)
  const [toast, setToast] = useState('')
  const runLock = useRef(false)

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      services.correlation.overview(),
      services.indicators.overview(),
    ]).then(
      ([clusters, indicators]) => {
        if (cancelled) return
        setItems(clusters)
        setSharedCount(indicators.filter((i) => i.isShared).length)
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

  function updateParams(patch: Record<string, string>) {
    const next = new URLSearchParams(searchParams)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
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
      if (districtFilter && !item.districts.includes(districtFilter)) return false
      if (invFilter === 'yes' && item.linkedInvestigationCount === 0) return false
      if (invFilter === 'no' && item.linkedInvestigationCount > 0) return false
      if (needle) {
        const text = [
          item.cluster.id,
          ...item.districts,
          ...item.cluster.indicatorIds,
        ]
          .join(' ')
          .toLowerCase()
        if (!text.includes(needle)) return false
      }
      return true
    })
    return [...rows].sort((a, b) => {
      if (sort === 'indicators_desc') {
        return (
          b.sharedIndicatorCount - a.sharedIndicatorCount ||
          a.cluster.id.localeCompare(b.cluster.id)
        )
      }
      if (sort === 'id_asc') {
        return a.cluster.id.localeCompare(b.cluster.id)
      }
      return (
        b.complaintCount - a.complaintCount ||
        a.cluster.id.localeCompare(b.cluster.id)
      )
    })
  }, [items, search, districtFilter, invFilter, sort])

  const stats = useMemo(() => {
    const all = items ?? []
    const linkedComplaints = new Set<string>()
    for (const item of all) {
      for (const cid of item.cluster.complaintIds) linkedComplaints.add(cid)
    }
    return {
      clusters: all.length,
      linkedComplaints: linkedComplaints.size,
      investigated: all.filter((i) => i.linkedInvestigationCount > 0).length,
    }
  }, [items])

  async function executeCorrelation() {
    if (!officer || runLock.current) return
    runLock.current = true
    setRunning(true)
    setRunError(null)
    try {
      const result = await services.correlation.run({ officerId: officer.id }, 2)
      setLastRun(result)
      setToast(
        t('intelligence.correlation.runResult', {
          created: result.createdCount,
          updated: result.updatedCount,
          unchanged: result.unchangedCount,
          preserved: result.preservedInvestigatedCount,
          total: result.totalClusters,
        }),
      )
    } catch (err) {
      setRunError(
        err instanceof ServiceError
          ? t(err.translationKey)
          : t('mock.errors.internal'),
      )
    } finally {
      runLock.current = false
      setRunning(false)
    }
  }

  const hasFilters = Boolean(search || districtFilter || invFilter)

  return (
    <div className="intel-root">
      <div className="intel-header">
        <div className="intel-header-text">
          <PageHeader
            title={t('shell.clusters')}
            description={t('shell.clustersDescription')}
          />
        </div>
        <div className="intel-header-actions">
          <Button
            tone="outline"
            onClick={() => {
              setLoading(true)
              setRefreshTick((tick) => tick + 1)
            }}
            disabled={loading || running}
          >
            <RefreshCw className={loading ? 'spin' : undefined} aria-hidden="true" />
            {t('intelligence.refresh')}
          </Button>
          {canCorrelate && (
            <Button
              tone="primary"
              loading={running}
              onClick={() => setConfirmOpen(true)}
            >
              <Play aria-hidden="true" />
              {running
                ? t('intelligence.correlation.running')
                : t('intelligence.correlation.runAction')}
            </Button>
          )}
        </div>
      </div>

      <Alert tone="info">{t('intelligence.prototypeBanner')}</Alert>
      {!canCorrelate && (
        <small>{t('intelligence.correlation.runReadOnly')}</small>
      )}
      {runError && <Alert tone="error">{runError}</Alert>}
      {lastRun && (
        <Alert tone="success">
          {t('intelligence.correlation.runResult', {
            created: lastRun.createdCount,
            updated: lastRun.updatedCount,
            unchanged: lastRun.unchangedCount,
            preserved: lastRun.preservedInvestigatedCount,
            total: lastRun.totalClusters,
          })}
        </Alert>
      )}

      <div className="intel-stats">
        <DashboardStatCard
          label={t('intelligence.correlation.stats.clusters')}
          value={items ? stats.clusters : null}
          icon={Layers}
        />
        <DashboardStatCard
          label={t('intelligence.correlation.stats.sharedIndicators')}
          value={items ? sharedCount : null}
          icon={Share2}
          accent="maroon"
          to="/intelligence/indicators?sharing=shared"
        />
        <DashboardStatCard
          label={t('intelligence.correlation.stats.linkedComplaints')}
          value={items ? stats.linkedComplaints : null}
          icon={FolderSearch}
          accent="gold"
        />
        <DashboardStatCard
          label={t('intelligence.correlation.stats.investigated')}
          value={items ? stats.investigated : null}
          icon={Layers}
          accent="primary"
        />
      </div>

      <Card className="intel-panel">
        <div className="intel-filters-top">
          <SearchInput
            label={t('intelligence.correlation.filters.search')}
            value={search}
            onValue={(value) => updateParams({ q: value })}
          />
          <Select
            label={t('intelligence.correlation.filters.sort')}
            value={sort}
            onChange={(e) => updateParams({ sort: e.target.value })}
          >
            <option value="complaints_desc">
              {t('intelligence.correlation.filters.sortComplaintsDesc')}
            </option>
            <option value="indicators_desc">
              {t('intelligence.correlation.filters.sortIndicatorsDesc')}
            </option>
            <option value="id_asc">
              {t('intelligence.correlation.filters.sortIdAsc')}
            </option>
          </Select>
        </div>
        <div className="intel-filters-grid">
          <Select
            label={t('intelligence.correlation.filters.district')}
            value={districtFilter}
            onChange={(e) => updateParams({ district: e.target.value })}
          >
            <option value="">
              {t('intelligence.correlation.filters.allDistricts')}
            </option>
            {availableDistricts.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </Select>
          <Select
            label={t('intelligence.correlation.filters.investigation')}
            value={invFilter}
            onChange={(e) => updateParams({ inv: e.target.value })}
          >
            <option value="">
              {t('intelligence.correlation.filters.allInvestigations')}
            </option>
            <option value="yes">
              {t('intelligence.correlation.filters.investigated')}
            </option>
            <option value="no">
              {t('intelligence.correlation.filters.uninvestigated')}
            </option>
          </Select>
        </div>
        <div className="intel-filters-foot">
          <small>
            {formatNumber(filtered.length, i18n.language)} ·{' '}
            {t('intelligence.preliminaryBadge')}
          </small>
          <Button
            tone="outline"
            disabled={!hasFilters}
            onClick={clearFilters}
          >
            <X aria-hidden="true" />
            {t('intelligence.correlation.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="intel-panel">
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
          <EmptyState
            title={
              items?.length === 0
                ? t('intelligence.correlation.noShared')
                : t('intelligence.correlation.empty')
            }
          >
            {hasFilters && (
              <Button tone="outline" onClick={clearFilters}>
                {t('intelligence.correlation.filters.clear')}
              </Button>
            )}
          </EmptyState>
        </Card>
      ) : (
        <Card className="intel-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.clusters')}
            tabIndex={0}
          >
            <table className="intel-table">
              <thead>
                <tr>
                  <th scope="col">{t('intelligence.correlation.columns.cluster')}</th>
                  <th scope="col" className="intel-num">
                    {t('intelligence.correlation.columns.complaints')}
                  </th>
                  <th scope="col" className="intel-num">
                    {t('intelligence.correlation.columns.indicators')}
                  </th>
                  <th scope="col">{t('intelligence.correlation.columns.types')}</th>
                  <th scope="col">
                    {t('intelligence.correlation.columns.districts')}
                  </th>
                  <th scope="col">
                    {t('intelligence.correlation.columns.updated')}
                  </th>
                  <th scope="col">
                    {t('intelligence.correlation.columns.investigation')}
                  </th>
                  <th scope="col">
                    {t('intelligence.correlation.columns.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const id = item.cluster.id
                  return (
                    <tr key={id}>
                      <td className="intel-mono">
                        <Link
                          to={`/intelligence/correlation/${encodeURIComponent(id)}`}
                        >
                          {id}
                        </Link>
                        {item.hasHighFrequencyIndicator && (
                          <div>
                            <span
                              className="intel-badge"
                              style={{ ['--tone' as string]: 'var(--warning)' }}
                            >
                              {t('intelligence.highFrequencyBadge')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="intel-num">
                        {formatNumber(item.complaintCount, i18n.language)}
                      </td>
                      <td className="intel-num">
                        {formatNumber(item.sharedIndicatorCount, i18n.language)}
                      </td>
                      <td>
                        <div className="intel-chips">
                          {Object.entries(item.indicatorTypeCounts).map(
                            ([type, count]) => (
                              <span key={type} className="intel-badge">
                                {indicatorTypeLabel(type, t)} ({count})
                              </span>
                            ),
                          )}
                        </div>
                      </td>
                      <td>{item.districts.join(', ') || '—'}</td>
                      <td>
                        {item.lastSeenAt
                          ? formatIstDateTime(item.lastSeenAt, i18n.language)
                          : '—'}
                      </td>
                      <td>
                        {item.linkedInvestigationCount > 0 ? (
                          <span
                            className="intel-badge"
                            style={{ ['--tone' as string]: 'var(--info)' }}
                          >
                            {t('intelligence.correlation.preservedBadge')} (
                            {item.linkedInvestigationCount})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <div className="intel-link-row">
                          <Link
                            to={`/intelligence/correlation/${encodeURIComponent(id)}`}
                          >
                            {t('complaints.viewDetails')}
                          </Link>
                          <Link
                            to={`/intelligence/graph?scope=cluster&id=${encodeURIComponent(id)}`}
                          >
                            {t('intelligence.correlation.openGraph')}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={t('intelligence.correlation.runTitle')}
        onClose={() => setConfirmOpen(false)}
        confirmLabel={t('intelligence.correlation.runConfirm')}
        onConfirm={() => void executeCorrelation()}
      >
        <p>{t('intelligence.correlation.runDescription')}</p>
      </ConfirmDialog>

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
