import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { CheckCircle2, FilePlus2, Files, Layers, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { ReportOverviewItem } from '../../types/domain/models'
import { usePermission } from '../../hooks/usePermission'
import { Button, SearchInput, Select } from '../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../components/ui/Display'
import { PageHeader, Pagination } from '../../components/ui/Navigation'
import { DashboardStatCard } from '../dashboard/components/DashboardStatCard'
import { formatIstDateTime, statusTone } from '../dashboard/utils/format'
import '../../styles/reports.css'

export function ReportListPage() {
  const { t, i18n } = useTranslation()
  const canInvestigate = usePermission('investigate')
  const canReview = usePermission('review')
  const canGenerate = canInvestigate || canReview
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [items, setItems] = useState<ReportOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 10

  useEffect(() => {
    let cancelled = false
    void services.reports.overview().then(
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
    return {
      total: all.length,
      preliminary: all.filter((i) => i.report.classification === 'preliminary')
        .length,
      reviewed: all.filter(
        (i) => i.report.classification === 'officer-reviewed',
      ).length,
      latest: all.filter((i) => i.isLatest).length,
    }
  }, [items])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      const rep = item.report
      if (typeFilter && (rep.reportType ?? rep.classification) !== typeFilter)
        return false
      if (needle) {
        const hay = `${rep.id} ${rep.investigationId} ${item.sourceReference}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [items, search, typeFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="rep-root">
      <div className="rep-header">
        <PageHeader
          title={t('shell.reports')}
          description={t('reportFlow.repositorySubtitle')}
        />
        {canGenerate && (
          <Link className="btn primary" to="/reports/generate">
            <FilePlus2 aria-hidden="true" />
            {t('reportFlow.openGenerate')}
          </Link>
        )}
      </div>

      <Alert tone="info">{t('reportFlow.prototypeBanner')}</Alert>

      <div className="rep-stats">
        <DashboardStatCard
          label={t('reportFlow.stats.total')}
          value={items ? stats.total : null}
          icon={Files}
          accent="primary"
        />
        <DashboardStatCard
          label={t('reportFlow.stats.preliminary')}
          value={items ? stats.preliminary : null}
          icon={Layers}
          accent="warning"
        />
        <DashboardStatCard
          label={t('reportFlow.stats.reviewed')}
          value={items ? stats.reviewed : null}
          icon={CheckCircle2}
          accent="success"
        />
        <DashboardStatCard
          label={t('reportFlow.stats.versions')}
          value={items ? stats.latest : null}
          icon={Files}
        />
      </div>

      <Card className="rep-panel">
        <div className="rep-filters-grid">
          <SearchInput
            label={t('reportFlow.filters.search')}
            value={search}
            onValue={(v) => {
              setSearch(v)
              setPage(1)
            }}
          />
          <Select
            label={t('reportFlow.filters.type')}
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('reportFlow.filters.allTypes')}</option>
            {(
              ['preliminary', 'officer-reviewed', 'rejected-summary'] as const
            ).map((ty) => (
              <option key={ty} value={ty}>
                {t('reportFlow.types.' + ty)}
              </option>
            ))}
          </Select>
          <Button
            tone="outline"
            onClick={() => {
              setSearch('')
              setTypeFilter('')
              setPage(1)
            }}
          >
            <X aria-hidden="true" />
            {t('reportFlow.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="rep-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="rep-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
          </ErrorState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rep-panel">
          <EmptyState title={t('noResults')} />
        </Card>
      ) : (
        <Card className="rep-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.reports')}
            tabIndex={0}
          >
            <table className="rep-table">
              <thead>
                <tr>
                  <th scope="col">Report ID</th>
                  <th scope="col">Investigation</th>
                  <th scope="col">Version</th>
                  <th scope="col">Classification</th>
                  <th scope="col">Generated (IST)</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => {
                  const rep = item.report
                  const typeKey = rep.reportType ?? rep.classification
                  return (
                    <tr key={rep.id}>
                      <td className="rep-mono">
                        <Link to={`/reports/${encodeURIComponent(rep.id)}`}>
                          {rep.id}
                        </Link>
                      </td>
                      <td className="rep-mono">
                        <Link
                          to={`/investigations/${encodeURIComponent(rep.investigationId)}`}
                        >
                          {rep.investigationId}
                        </Link>
                      </td>
                      <td>
                        v{rep.version ?? 1}
                        {item.isLatest ? ' (latest)' : ''}
                      </td>
                      <td>
                        <span
                          className="rep-badge"
                          style={{
                            ['--tone' as string]: statusTone(
                              rep.classification === 'officer-reviewed'
                                ? 'approved'
                                : 'pending',
                            ),
                          }}
                        >
                          {t('reportFlow.types.' + typeKey, {
                            defaultValue: typeKey,
                          })}
                        </span>
                      </td>
                      <td>{formatIstDateTime(rep.createdAt, i18n.language)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pages={totalPages} onPage={setPage} />
        </Card>
      )}
    </div>
  )
}
