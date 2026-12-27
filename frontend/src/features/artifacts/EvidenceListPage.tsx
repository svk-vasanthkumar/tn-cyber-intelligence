import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type { EvidenceOverviewItem } from '../../types/domain/models'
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
import { formatIstDateTime, statusLabel, statusTone } from '../dashboard/utils/format'
import '../../styles/artifacts.css'

export function EvidenceListPage() {
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<EvidenceOverviewItem[] | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  const search = searchParams.get('q') ?? ''
  const integrityFilter = searchParams.get('integrity') ?? ''
  const typeFilter = searchParams.get('type') ?? ''
  const invFilter = searchParams.get('investigationId') ?? ''
  const rawPage = Number(searchParams.get('page') ?? '1')
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1
  const pageSize = 10

  useEffect(() => {
    let cancelled = false
    void services.evidence.overview().then(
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

  function updateParams(patch: Record<string, string>, resetPage = true) {
    const next = new URLSearchParams(searchParams)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (resetPage) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  const stats = useMemo(() => {
    const all = items ?? []
    return {
      total: all.length,
      verified: all.filter((i) => i.record.integrity === 'verified').length,
      unchecked: all.filter((i) => i.record.integrity === 'unchecked').length,
      modified: all.filter((i) => i.record.integrity === 'modified').length,
    }
  }, [items])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      const r = item.record
      if (invFilter && r.investigationId !== invFilter) return false
      if (integrityFilter && r.integrity !== integrityFilter) return false
      if (typeFilter && (r.artifactType ?? 'legacy') !== typeFilter) return false
      if (needle) {
        const hay = `${r.id} ${r.fileName ?? ''} ${r.investigationId} ${r.sourceReference}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [items, search, invFilter, integrityFilter, typeFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="evd-root">
      <div className="evd-header">
        <PageHeader
          title={t('shell.evidence')}
          description={t('evidenceRepo.repositorySubtitle')}
        />
        <div className="evd-header-actions">
          <Link className="btn primary" to="/evidence/integrity">
            <ShieldCheck aria-hidden="true" />
            {t('evidenceRepo.openIntegrity')}
          </Link>
        </div>
      </div>

      <Alert tone="info">{t('evidenceRepo.prototypeBanner')}</Alert>

      <div className="evd-stats">
        <DashboardStatCard
          label={t('evidenceRepo.stats.total')}
          value={items ? stats.total : null}
          icon={Archive}
          accent="primary"
        />
        <DashboardStatCard
          label={t('evidenceRepo.stats.verified')}
          value={items ? stats.verified : null}
          icon={CheckCircle2}
          accent="success"
        />
        <DashboardStatCard
          label={t('evidenceRepo.stats.unchecked')}
          value={items ? stats.unchecked : null}
          icon={Clock3}
        />
        <DashboardStatCard
          label={t('evidenceRepo.stats.modified')}
          value={items ? stats.modified : null}
          icon={AlertTriangle}
          accent={stats.modified > 0 ? 'error' : 'primary'}
        />
      </div>

      <Card className="evd-panel">
        <div className="evd-filters-grid">
          <SearchInput
            label={t('evidenceRepo.filters.search')}
            value={search}
            onValue={(v) => updateParams({ q: v })}
          />
          <Select
            label={t('evidenceRepo.filters.integrity')}
            value={integrityFilter}
            onChange={(e) => updateParams({ integrity: e.target.value })}
          >
            <option value="">{t('evidenceRepo.filters.allIntegrity')}</option>
            {(['verified', 'unchecked', 'modified'] as const).map((st) => (
              <option key={st} value={st}>
                {statusLabel(st, t)}
              </option>
            ))}
          </Select>
          <Select
            label={t('evidenceRepo.filters.type')}
            value={typeFilter}
            onChange={(e) => updateParams({ type: e.target.value })}
          >
            <option value="">{t('evidenceRepo.filters.allTypes')}</option>
            {(
              [
                'website',
                'domain',
                'payment',
                'context',
                'risk',
                'results',
                'legacy',
              ] as const
            ).map((ty) => (
              <option key={ty} value={ty}>
                {ty}
              </option>
            ))}
          </Select>
          <Button
            tone="outline"
            onClick={() => setSearchParams({}, { replace: true })}
          >
            <X aria-hidden="true" />
            {t('evidenceRepo.filters.clear')}
          </Button>
        </div>
      </Card>

      {loading && !items ? (
        <Card className="evd-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="evd-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
          </ErrorState>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="evd-panel">
          <EmptyState title={t('noResults')} />
        </Card>
      ) : (
        <Card className="evd-panel">
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.evidence')}
            tabIndex={0}
          >
            <table className="evd-table">
              <thead>
                <tr>
                  <th scope="col">Evidence ID</th>
                  <th scope="col">Investigation</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="evd-num">
                    Bytes
                  </th>
                  <th scope="col">Integrity</th>
                  <th scope="col">Collected (IST)</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((item) => {
                  const r = item.record
                  return (
                    <tr key={r.id}>
                      <td className="evd-mono">
                        <Link to={`/evidence/${encodeURIComponent(r.id)}`}>
                          {r.id}
                        </Link>
                      </td>
                      <td className="evd-mono">
                        <Link
                          to={`/investigations/${encodeURIComponent(r.investigationId)}`}
                        >
                          {r.investigationId}
                        </Link>
                      </td>
                      <td className="evd-mono">{r.artifactType ?? 'legacy'}</td>
                      <td className="evd-num">{r.bytes}</td>
                      <td>
                        <span
                          className="evd-badge"
                          style={{ ['--tone' as string]: statusTone(r.integrity) }}
                        >
                          {statusLabel(r.integrity, t)}
                        </span>
                      </td>
                      <td>{formatIstDateTime(r.collectedAt, i18n.language)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            pages={totalPages}
            onPage={(next) => updateParams({ page: String(next) }, false)}
          />
        </Card>
      )}
    </div>
  )
}
