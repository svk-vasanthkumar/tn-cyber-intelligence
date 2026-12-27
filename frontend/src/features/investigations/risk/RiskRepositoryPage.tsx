import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, Clock3, Layers, ShieldAlert, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { RiskOverviewItem } from '../../../types/domain/models'
import { Button, SearchInput, Select } from '../../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  RiskBadge,
  Skeleton,
} from '../../../components/ui/Display'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import { formatIstDateTime } from '../../dashboard/utils/format'
import '../../../styles/risk.css'

export function RiskRepositoryPage() {
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [items, setItems] = useState<RiskOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [availFilter, setAvailFilter] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 10

  useEffect(() => {
    let cancelled = false
    void services.risk.overview().then(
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
    const assessed = all.filter((i) => i.assessment !== null)
    return {
      total: assessed.length,
      highCritical: assessed.filter(
        (i) => i.assessment?.level === 'high' || i.assessment?.level === 'critical',
      ).length,
      partial: all.filter((i) => i.availability === 'partial_inputs').length,
      unassessed: all.filter((i) => i.assessment === null).length,
    }
  }, [items])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (levelFilter && item.assessment?.level !== levelFilter) return false
      if (availFilter && item.availability !== availFilter) return false
      if (needle) {
        const hay = `${item.investigation.id} ${item.sourceReference} ${item.ownerName}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [items, search, levelFilter, availFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="rsk-root">
      <div className="rsk-header">
        <PageHeader
          title={t('shell.riskAssessment')}
          description={t('riskAssessments.repositorySubtitle')}
        />
      </div>

      <Alert tone="warning">{t('riskAssessments.interpretationBanner')}</Alert>

      <div className="rsk-stats">
        <DashboardStatCard
          label={t('riskAssessments.stats.total')}
          value={items ? stats.total : null}
          icon={ShieldAlert}
          accent="primary"
        />
        <DashboardStatCard
          label={t('riskAssessments.stats.highCritical')}
          value={items ? stats.highCritical : null}
          icon={AlertTriangle}
          accent={stats.highCritical > 0 ? 'error' : 'primary'}
        />
        <DashboardStatCard
          label={t('riskAssessments.stats.partial')}
          value={items ? stats.partial : null}
          icon={Layers}
          accent="warning"
        />
        <DashboardStatCard
          label={t('riskAssessments.stats.unassessed')}
          value={items ? stats.unassessed : null}
          icon={Clock3}
        />
      </div>

      <Card className="rsk-panel">
        <div className="rsk-filters-grid">
          <SearchInput
            label={t('riskAssessments.filters.search')}
            value={search}
            onValue={(v) => {
              setSearch(v)
              setPage(1)
            }}
          />
          <Select
            label={t('riskAssessments.filters.level')}
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('riskAssessments.filters.allLevels')}</option>
            {(['low', 'medium', 'high', 'critical'] as const).map((lvl) => (
              <option key={lvl} value={lvl}>
                {t(lvl)}
              </option>
            ))}
          </Select>
          <Select
            label={t('riskAssessments.filters.availability')}
            value={availFilter}
            onChange={(e) => {
              setAvailFilter(e.target.value)
              setPage(1)
            }}
          >
            <option value="">
              {t('riskAssessments.filters.allAvailability')}
            </option>
            {(
              [
                'available',
                'partial_inputs',
                'historical_incomplete',
                'not_assessed',
              ] as const
            ).map((av) => (
              <option key={av} value={av}>
                {t('riskAssessments.availability.' + av)}
              </option>
            ))}
          </Select>
          <Button
            tone="outline"
            onClick={() => {
              setSearch('')
              setLevelFilter('')
              setAvailFilter('')
              setPage(1)
            }}
          >
            <X aria-hidden="true" />
            {t('riskAssessments.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="rsk-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="rsk-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
          </ErrorState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rsk-panel">
          <EmptyState title={t('noResults')} />
        </Card>
      ) : (
        <Card className="rsk-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.riskAssessment')}
            tabIndex={0}
          >
            <table className="rsk-table">
              <thead>
                <tr>
                  <th scope="col">Investigation</th>
                  <th scope="col">Source ref</th>
                  <th scope="col" className="rsk-num">
                    Score
                  </th>
                  <th scope="col">Level</th>
                  <th scope="col">Availability</th>
                  <th scope="col" className="rsk-num">
                    Flags
                  </th>
                  <th scope="col">Updated (IST)</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={row.investigation.id}>
                    <td className="rsk-mono">
                      <Link
                        to={`/investigations/${encodeURIComponent(row.investigation.id)}/risk`}
                      >
                        {row.investigation.id}
                      </Link>
                    </td>
                    <td className="rsk-mono">{row.sourceReference}</td>
                    <td className="rsk-num">
                      {row.assessment ? `${row.assessment.score}/100` : '—'}
                    </td>
                    <td>
                      {row.assessment ? (
                        <RiskBadge risk={row.assessment.level} />
                      ) : (
                        t('investigations.notAssessed')
                      )}
                    </td>
                    <td>
                      <span className="rsk-badge">
                        {t('riskAssessments.availability.' + row.availability)}
                      </span>
                    </td>
                    <td className="rsk-num">{row.contributionCount}</td>
                    <td>
                      {formatIstDateTime(
                        row.assessment?.createdAt ?? row.investigation.updatedAt,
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
