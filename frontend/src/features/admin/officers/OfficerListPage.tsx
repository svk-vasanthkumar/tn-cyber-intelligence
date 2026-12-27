import { useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { Officer, OfficerRole } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { useMockQuery } from '../../../hooks/useMockQuery'
import { SUPPORTED_ROLES } from '../../../services/mock/officers/validation'
import { countActiveAdministrators } from '../../../services/mock/officers/accountPolicy'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { Button, Input, SearchInput, Select } from '../../../components/ui/Controls'
import { PageHeader, Pagination } from '../../../components/ui/Navigation'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { AccountStatusDialog } from './components/AccountStatusDialog'
import '../../../styles/administration.css'

type SortKey = 'name_asc' | 'name_desc' | 'username_asc' | 'role' | 'created_desc'
const pageSizes = [10, 25, 50] as const

const loadOfficers = async () => {
  const res = await services.officers.list({ limit: 200 })
  return res.items
}

function errorKey(error: unknown): string {
  if (error instanceof ServiceError) {
    if (error.fields?.self === 'deactivation')
      return 'admin.officers.errors.selfDeactivation'
    if (error.fields?.active === 'lastAdmin')
      return 'admin.officers.errors.lastAdminDeactivate'
    return error.translationKey
  }
  return 'mock.errors.internal'
}

export function OfficerListPage() {
  const { t, i18n } = useTranslation()
  const currentOfficer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const { data: officers, error } = useMockQuery(loadOfficers)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<OfficerRole | ''>('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [createdFrom, setCreatedFrom] = useState('')
  const [sort, setSort] = useState<SortKey>('name_asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<(typeof pageSizes)[number]>(10)
  const [statusTarget, setStatusTarget] = useState<{
    officer: Officer
    nextActive: boolean
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)

  const stats = useMemo(() => {
    const list = officers ?? []
    const byRole: Record<OfficerRole, number> = {
      administrator: 0,
      investigator: 0,
      reviewer: 0,
      analyst: 0,
    }
    let active = 0
    for (const row of list) {
      if (row.active) active++
      byRole[row.role]++
    }
    return {
      total: list.length,
      active,
      inactive: list.length - active,
      byRole,
      activeAdmins: countActiveAdministrators(list),
    }
  }, [officers])

  const filtered = useMemo(() => {
    const list = officers ?? []
    const needle = search.trim().toLowerCase()
    const matches = list.filter((row) => {
      if (roleFilter && row.role !== roleFilter) return false
      if (statusFilter === 'active' && !row.active) return false
      if (statusFilter === 'inactive' && row.active) return false
      if (createdFrom && row.createdAt && row.createdAt.slice(0, 10) < createdFrom) {
        return false
      }
      if (createdFrom && !row.createdAt) return false
      if (needle) {
        return (
          row.username.toLowerCase().includes(needle) ||
          row.name.toLowerCase().includes(needle) ||
          row.id.toLowerCase().includes(needle)
        )
      }
      return true
    })
    matches.sort((a, b) => {
      if (sort === 'name_desc') return b.name.localeCompare(a.name)
      if (sort === 'username_asc') return a.username.localeCompare(b.username)
      if (sort === 'role') return a.role.localeCompare(b.role) || a.name.localeCompare(b.name)
      if (sort === 'created_desc') {
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id)
      }
      return a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    })
    return matches
  }, [officers, search, roleFilter, statusFilter, createdFrom, sort])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function handleConfirmStatus() {
    if (!statusTarget || !currentOfficer) return
    setBusy(true)
    setDialogError(null)
    try {
      await services.officers.setActive(
        statusTarget.officer.id,
        statusTarget.nextActive,
        { officerId: currentOfficer.id },
      )
      setNotice({
        text: t(
          statusTarget.nextActive
            ? 'admin.officers.activatedNotice'
            : 'admin.officers.deactivatedNotice',
          { username: statusTarget.officer.username },
        ),
        error: false,
      })
      setStatusTarget(null)
    } catch (cause) {
      setDialogError(t(errorKey(cause)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack min-w-0" data-revision={revision}>
      <PageHeader
        title={t('admin.officers.title')}
        description={t('admin.officers.description')}
      >
        <div className="adm-actions">
          <Link className="btn outline" to="/admin/permissions">
            <ShieldCheck size={16} aria-hidden="true" />
            {t('admin.permissions.title')}
          </Link>
          <Button
            tone="outline"
            onClick={() => void loadOfficers().catch(() => undefined)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {t('dashboard.refresh')}
          </Button>
          <Link className="btn primary" to="/admin/officers/new">
            <UserPlus size={16} aria-hidden="true" />
            {t('admin.officers.newOfficer')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="info">{t('admin.officers.syntheticNotice')}</Alert>
      {notice && (
        <Alert tone={notice.error ? 'error' : 'success'}>{notice.text}</Alert>
      )}

      <section aria-labelledby="officer-stats-heading" className="adm-section">
        <h2 id="officer-stats-heading" className="sr-only">
          {t('admin.officers.summaryHeading')}
        </h2>
        <div className="adm-stats-grid">
          <DashboardStatCard
            label={t('admin.officers.stats.total')}
            value={stats.total}
            icon={Users}
          />
          <DashboardStatCard
            label={t('admin.officers.stats.active')}
            value={stats.active}
            icon={UserCheck}
            accent="success"
          />
          <DashboardStatCard
            label={t('admin.officers.stats.inactive')}
            value={stats.inactive}
            icon={UserX}
            accent={stats.inactive > 0 ? 'warning' : 'primary'}
          />
          <DashboardStatCard
            label={t('auth.roles.administrator')}
            value={stats.byRole.administrator}
            icon={ShieldCheck}
            accent="maroon"
          />
          <DashboardStatCard
            label={t('auth.roles.investigator')}
            value={stats.byRole.investigator}
            icon={Users}
          />
          <DashboardStatCard
            label={t('auth.roles.reviewer')}
            value={stats.byRole.reviewer}
            icon={Users}
          />
          <DashboardStatCard
            label={t('auth.roles.analyst')}
            value={stats.byRole.analyst}
            icon={Users}
          />
        </div>
      </section>

      <Card className="shell-panel stack">
        <div className="adm-filters">
          <SearchInput
            label={t('admin.officers.searchLabel')}
            value={search}
            onValue={(value) => {
              setSearch(value)
              setPage(1)
            }}
          />
          <Select
            label={t('admin.officers.role')}
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value as OfficerRole | '')
              setPage(1)
            }}
          >
            <option value="">{t('admin.officers.allRoles')}</option>
            {SUPPORTED_ROLES.map((role) => (
              <option key={role} value={role}>
                {t('auth.roles.' + role)}
              </option>
            ))}
          </Select>
          <Select
            label={t('admin.officers.status')}
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(
                event.target.value as 'all' | 'active' | 'inactive',
              )
              setPage(1)
            }}
          >
            <option value="all">{t('admin.officers.allStatuses')}</option>
            <option value="active">{t('admin.officers.active')}</option>
            <option value="inactive">{t('admin.officers.inactive')}</option>
          </Select>
          <Input
            label={t('admin.officers.createdAfter')}
            type="date"
            value={createdFrom}
            onChange={(event) => {
              setCreatedFrom(event.target.value)
              setPage(1)
            }}
          />
          <Select
            label={t('admin.officers.sortBy')}
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
          >
            <option value="name_asc">{t('admin.officers.sortNameAsc')}</option>
            <option value="name_desc">{t('admin.officers.sortNameDesc')}</option>
            <option value="username_asc">{t('admin.officers.sortUsernameAsc')}</option>
            <option value="role">{t('admin.officers.sortRole')}</option>
            <option value="created_desc">{t('admin.officers.sortCreatedDesc')}</option>
          </Select>
          <Button
            tone="outline"
            onClick={() => {
              setSearch('')
              setRoleFilter('')
              setStatusFilter('all')
              setCreatedFrom('')
              setSort('name_asc')
              setPage(1)
            }}
          >
            {t('clear')}
          </Button>
        </div>

        {error ? (
          <ErrorState title={t('mock.errors.unavailable')}>
            <p>{t('admin.officers.loadError')}</p>
          </ErrorState>
        ) : !officers ? (
          <Skeleton />
        ) : visible.length === 0 ? (
          <EmptyState title={t('admin.officers.empty')} />
        ) : (
          <>
            <div
              className="table-wrap"
              role="region"
              aria-label={t('admin.officers.tableCaption')}
              tabIndex={0}
            >
              <table>
                <caption className="sr-only">
                  {t('admin.officers.tableCaption')}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.officers.displayName')}</th>
                    <th scope="col">{t('admin.officers.username')}</th>
                    <th scope="col">{t('admin.officers.role')}</th>
                    <th scope="col">{t('admin.officers.status')}</th>
                    <th scope="col">{t('admin.officers.createdAt')}</th>
                    <th scope="col">{t('admin.officers.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const isSelf = currentOfficer?.id === row.id
                    const isLastAdmin =
                      row.active &&
                      row.role === 'administrator' &&
                      stats.activeAdmins <= 1
                    return (
                      <tr key={row.id}>
                        <td>
                          <Link to={`/admin/officers/${encodeURIComponent(row.id)}`}>
                            {row.name}
                          </Link>
                          <div className="adm-mono">
                            <small>{row.id}</small>
                          </div>
                        </td>
                        <td className="adm-mono">{row.username}</td>
                        <td>{t('auth.roles.' + row.role)}</td>
                        <td>
                          <span
                            className="adm-badge"
                            style={{
                              ['--tone' as string]: row.active
                                ? 'var(--success)'
                                : 'var(--error)',
                            }}
                          >
                            {t(
                              row.active
                                ? 'admin.officers.active'
                                : 'admin.officers.inactive',
                            )}
                          </span>
                        </td>
                        <td>
                          {row.createdAt
                            ? formatIstDateTime(row.createdAt, i18n.language)
                            : t('admin.officers.seededBaseline')}
                        </td>
                        <td>
                          <div className="adm-actions">
                            <Link
                              className="btn outline"
                              to={`/admin/officers/${encodeURIComponent(row.id)}`}
                            >
                              {t('admin.officers.view')}
                            </Link>
                            <Link
                              className="btn outline"
                              to={`/admin/officers/${encodeURIComponent(row.id)}/edit`}
                            >
                              {t('admin.officers.edit')}
                            </Link>
                            <Button
                              tone={row.active ? 'outline' : 'primary'}
                              disabled={row.active && (isSelf || isLastAdmin)}
                              onClick={() => {
                                setDialogError(null)
                                setStatusTarget({
                                  officer: row,
                                  nextActive: !row.active,
                                })
                              }}
                            >
                              {t(
                                row.active
                                  ? 'admin.officers.deactivate'
                                  : 'admin.officers.activate',
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="adm-toolbar">
              <small>
                {t('admin.officers.showingCount', {
                  shown: visible.length,
                  total: filtered.length,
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

      <AccountStatusDialog
        open={statusTarget !== null}
        officer={statusTarget?.officer ?? null}
        nextActive={statusTarget?.nextActive ?? false}
        busy={busy}
        error={dialogError}
        onClose={() => {
          setStatusTarget(null)
          setDialogError(null)
        }}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  )
}
