import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
  ShieldAlert,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { ReviewQueueEntry } from '../../types/domain/models'
import { Button, SearchInput, Select } from '../../components/ui/Controls'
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
import { formatIstDateTime, statusTone } from '../dashboard/utils/format'
import '../../styles/reviews.css'

export function ReviewQueuePage() {
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [items, setItems] = useState<ReviewQueueEntry[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 10

  useEffect(() => {
    let cancelled = false
    void services.reviews.queue().then(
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
  }, [revision])

  const stats = useMemo(() => {
    const all = items ?? []
    const eligiblePending = all.filter((i) => i.eligibleForCurrentOfficer)
    return {
      pending: eligiblePending.length,
      highCritical: eligiblePending.filter(
        (i) => i.riskLevel === 'high' || i.riskLevel === 'critical',
      ).length,
      integrityWarn: eligiblePending.filter(
        (i) => i.evidenceModifiedCount > 0,
      ).length,
      completed: all.filter(
        (i) =>
          i.reviewState === 'approved' ||
          i.reviewState === 'returned' ||
          i.reviewState === 'rejected',
      ).length,
    }
  }, [items])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (stateFilter && item.reviewState !== stateFilter) return false
      if (needle) {
        const hay = `${item.investigation.id} ${item.sourceReference} ${item.ownerName}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [items, search, stateFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="rev-root">
      <div className="rev-header">
        <PageHeader
          title={t('shell.reviews')}
          description={t('reviewFlow.queueSubtitle')}
        />
        <div className="rev-header-actions">
          <Link className="btn outline" to="/reviews/history">
            <History aria-hidden="true" />
            {t('reviewFlow.openHistory')}
          </Link>
        </div>
      </div>

      <Alert tone="info">{t('reviewFlow.prototypeBanner')}</Alert>

      <div className="rev-stats">
        <DashboardStatCard
          label={t('reviewFlow.stats.pending')}
          value={items ? stats.pending : null}
          icon={ClipboardCheck}
          accent="primary"
        />
        <DashboardStatCard
          label={t('reviewFlow.stats.highCritical')}
          value={items ? stats.highCritical : null}
          icon={ShieldAlert}
          accent={stats.highCritical > 0 ? 'error' : 'primary'}
        />
        <DashboardStatCard
          label={t('reviewFlow.stats.integrityWarn')}
          value={items ? stats.integrityWarn : null}
          icon={AlertTriangle}
          accent={stats.integrityWarn > 0 ? 'warning' : 'primary'}
        />
        <DashboardStatCard
          label={t('reviewFlow.stats.completed')}
          value={items ? stats.completed : null}
          icon={CheckCircle2}
          accent="success"
        />
      </div>

      <Card className="rev-panel">
        <div className="rev-filters-grid">
          <SearchInput
            label={t('reviewFlow.filters.search')}
            value={search}
            onValue={(v) => {
              setSearch(v)
              setPage(1)
            }}
          />
          <Select
            label={t('reviewFlow.filters.state')}
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('reviewFlow.filters.allStates')}</option>
            {(['pending', 'approved', 'returned', 'rejected'] as const).map(
              (st) => (
                <option key={st} value={st}>
                  {t('reviewFlow.states.' + st)}
                </option>
              ),
            )}
          </Select>
          <Button
            tone="outline"
            onClick={() => {
              setSearch('')
              setStateFilter('')
              setPage(1)
            }}
          >
            <X aria-hidden="true" />
            {t('reviewFlow.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="rev-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="rev-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
          </ErrorState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rev-panel">
          <EmptyState title={t('noResults')} />
        </Card>
      ) : (
        <Card className="rev-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.reviews')}
            tabIndex={0}
          >
            <table className="rev-table">
              <thead>
                <tr>
                  <th scope="col">Investigation</th>
                  <th scope="col">Source</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Risk</th>
                  <th scope="col" className="rev-num">
                    Evidence
                  </th>
                  <th scope="col">Review state</th>
                  <th scope="col">Updated (IST)</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((entry) => (
                  <tr key={entry.investigation.id}>
                    <td className="rev-mono">
                      <Link
                        to={`/reviews/${encodeURIComponent(entry.investigation.id)}`}
                      >
                        {entry.investigation.id}
                      </Link>
                    </td>
                    <td className="rev-mono">{entry.sourceReference}</td>
                    <td>{entry.ownerName}</td>
                    <td>
                      {entry.riskLevel ? (
                        <RiskBadge risk={entry.riskLevel} />
                      ) : (
                        t('investigations.notAssessed')
                      )}
                    </td>
                    <td className="rev-num">
                      {entry.evidenceCount}
                      {entry.evidenceModifiedCount > 0 && ' (!)'}
                    </td>
                    <td>
                      <span
                        className="rev-badge"
                        style={{
                          ['--tone' as string]: statusTone(entry.reviewState),
                        }}
                      >
                        {t('reviewFlow.states.' + entry.reviewState)}
                      </span>
                    </td>
                    <td>
                      {formatIstDateTime(
                        entry.submittedAt ?? entry.investigation.updatedAt,
                        i18n.language,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pages={totalPages} onPage={setPage} />
        </Card>
      )}
    </div>
  )
}
