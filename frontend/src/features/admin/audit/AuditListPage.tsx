import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { OfficerRole } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { useMockQuery } from '../../../hooks/useMockQuery'
import {
  filterAndSortAuditEvents,
  summarizeAuditEvents,
  type AuditFilterState,
} from '../../../services/mock/audit/filtering'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { Select } from '../../../components/ui/Controls'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import { formatIstDateTime, statusLabel, statusTone } from '../../dashboard/utils/format'
import { AuditSummary } from './components/AuditSummary'
import { AuditFilters } from './components/AuditFilters'
import { AuditExportActions } from './components/AuditExportActions'
import '../../../styles/audit.css'

const pageSizes = [10, 25, 50] as const

export function AuditListPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [searchParams, setSearchParams] = useSearchParams()

  const load = useCallback(async () => {
    if (!officer) throw new ServiceError('unauthorised')
    return services.audit.all({ officerId: officer.id })
  }, [officer])

  const { data, error } = useMockQuery(load)

  const [filters, setFilters] = useState<AuditFilterState>(() => ({
    search: searchParams.get('q') ?? '',
    actorId: searchParams.get('actor') ?? '',
    actorRole: (searchParams.get('role') as OfficerRole | '') ?? '',
    action: searchParams.get('action') ?? '',
    resourceType: searchParams.get('resource') ?? '',
    outcome: (searchParams.get('outcome') as AuditFilterState['outcome']) ?? '',
    fromDate: searchParams.get('from') ?? '',
    toDate: searchParams.get('to') ?? '',
    sort: 'newest',
  }))
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<(typeof pageSizes)[number]>(25)

  function patchFilters(patch: Partial<AuditFilterState>) {
    setFilters((prev) => {
      const next = { ...prev, ...patch }
      const params = new URLSearchParams()
      if (next.search) params.set('q', next.search)
      if (next.actorId) params.set('actor', next.actorId)
      if (next.actorRole) params.set('role', next.actorRole)
      if (next.action) params.set('action', next.action)
      if (next.resourceType) params.set('resource', next.resourceType)
      if (next.outcome) params.set('outcome', next.outcome)
      if (next.fromDate) params.set('from', next.fromDate)
      if (next.toDate) params.set('to', next.toDate)
      setSearchParams(params, { replace: true })
      return next
    })
    setPage(1)
  }

  const actorMap = useMemo(
    () => new Map(Object.entries(data?.officers ?? {})),
    [data?.officers],
  )
  const officerOptions = useMemo(
    () =>
      Object.entries(data?.officers ?? {})
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data?.officers],
  )
  const actionOptions = useMemo(
    () =>
      Array.from(new Set((data?.events ?? []).map((e) => e.action))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [data?.events],
  )
  const resourceOptions = useMemo(
    () =>
      Array.from(new Set((data?.events ?? []).map((e) => e.resourceType))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [data?.events],
  )

  const invalidRange = Boolean(
    filters.fromDate && filters.toDate && filters.fromDate > filters.toDate,
  )

  const filteredEvents = useMemo(() => {
    if (!data || invalidRange) return []
    return filterAndSortAuditEvents(data.events, filters, actorMap)
  }, [data, filters, actorMap, invalidRange])

  const allTimeSummary = useMemo(
    () => summarizeAuditEvents(data?.events ?? []),
    [data?.events],
  )
  const filteredSummary = useMemo(
    () => summarizeAuditEvents(filteredEvents),
    [filteredEvents],
  )

  const isFiltered = Boolean(
    filters.search ||
      filters.actorId ||
      filters.actorRole ||
      filters.action ||
      filters.resourceType ||
      filters.outcome ||
      filters.fromDate ||
      filters.toDate,
  )

  const scopeSummary = isFiltered
    ? [
        filters.actorId && `actor=${filters.actorId}`,
        filters.actorRole && `role=${filters.actorRole}`,
        filters.action && `action=${filters.action}`,
        filters.resourceType && `resource=${filters.resourceType}`,
        filters.outcome && `outcome=${filters.outcome}`,
        filters.fromDate && `from=${filters.fromDate}`,
        filters.toDate && `to=${filters.toDate}`,
        filters.search && `search=${filters.search}`,
      ]
        .filter(Boolean)
        .join('; ')
    : 'all'

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const visible = filteredEvents.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  )

  return (
    <div className="stack" data-revision={revision}>
      <PageHeader
        title={t('admin.audit.title')}
        description={t('admin.audit.description')}
      />

      <Alert tone="warning">{t('admin.audit.prototypeLimitation')}</Alert>

      {data && (
        <AuditSummary
          filtered={filteredSummary}
          allTime={allTimeSummary}
          isFiltered={isFiltered}
        />
      )}

      <Card className="shell-panel stack">
        <AuditFilters
          filters={filters}
          officers={officerOptions}
          actions={actionOptions}
          resourceTypes={resourceOptions}
          onPatch={patchFilters}
          onClear={() =>
            patchFilters({
              search: '',
              actorId: '',
              actorRole: '',
              action: '',
              resourceType: '',
              outcome: '',
              fromDate: '',
              toDate: '',
              sort: 'newest',
            })
          }
        />

        {invalidRange && (
          <Alert tone="error">{t('admin.audit.invalidDateRange')}</Alert>
        )}

        {data && (
          <AuditExportActions
            events={filteredEvents}
            actorNames={actorMap}
            scopeSummary={scopeSummary}
          />
        )}

        {error ? (
          <ErrorState title={t('mock.errors.unavailable')}>
            <p>{t('admin.audit.loadError')}</p>
          </ErrorState>
        ) : !data ? (
          <Skeleton />
        ) : visible.length === 0 ? (
          <EmptyState title={t('admin.audit.empty')} />
        ) : (
          <>
            <div
              className="aud-table-wrap"
              role="region"
              aria-label={t('admin.audit.tableCaption')}
              tabIndex={0}
            >
              <table>
                <caption className="sr-only">
                  {t('admin.audit.tableCaption')}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.audit.eventId')}</th>
                    <th scope="col">{t('admin.audit.timestamp')}</th>
                    <th scope="col">{t('admin.audit.actor')}</th>
                    <th scope="col">{t('admin.audit.actorRole')}</th>
                    <th scope="col">{t('admin.audit.action')}</th>
                    <th scope="col">{t('admin.audit.resource')}</th>
                    <th scope="col">{t('admin.audit.outcome')}</th>
                    <th scope="col">{t('admin.audit.summary')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((event) => (
                    <tr key={event.id}>
                      <td className="aud-mono">
                        <Link to={`/admin/audit/${encodeURIComponent(event.id)}`}>
                          {event.id.length > 16
                            ? `${event.id.slice(0, 12)}…`
                            : event.id}
                        </Link>
                      </td>
                      <td>{formatIstDateTime(event.createdAt, i18n.language)}</td>
                      <td>
                        {event.actorId
                          ? actorMap.get(event.actorId) ?? event.actorId
                          : t('admin.audit.anonymous')}
                      </td>
                      <td>
                        {event.actorRole
                          ? t('auth.roles.' + event.actorRole)
                          : '—'}
                      </td>
                      <td className="aud-mono">{event.action}</td>
                      <td>
                        {event.resourceType}
                        {event.resourceId && (
                          <div className="aud-mono">
                            <small>{event.resourceId}</small>
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className="adm-badge"
                          style={{ ['--tone' as string]: statusTone(event.outcome) }}
                        >
                          {statusLabel(event.outcome, t)}
                        </span>
                      </td>
                      <td className="aud-summary-cell">{event.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="adm-toolbar">
              <small>
                {t('admin.audit.showingCount', {
                  shown: visible.length,
                  total: filteredEvents.length,
                })}
              </small>
              <div className="adm-actions">
                <Select
                  label={t('admin.officers.pageSize')}
                  value={String(pageSize)}
                  onChange={(event) => {
                    setPageSize(
                      Number(event.target.value) as (typeof pageSizes)[number],
                    )
                    setPage(1)
                  }}
                >
                  {pageSizes.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </Select>
                <Pagination
                  page={safePage}
                  pages={totalPages}
                  onPage={setPage}
                />
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
