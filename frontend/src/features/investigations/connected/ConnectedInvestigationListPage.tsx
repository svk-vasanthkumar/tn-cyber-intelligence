import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiInvestigations } from '../../../services'
import { BACKEND_INVESTIGATION_STATUSES } from '../../../services/http/dto/investigations'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { canMutateApiData } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

const PAGE_SIZE = 25

function statusTone(status: string): string {
  switch (status) {
    case 'completed':
      return 'var(--success)'
    case 'partial':
    case 'queued':
      return 'var(--warning)'
    case 'running':
      return 'var(--info)'
    case 'failed':
    case 'cancelled':
      return 'var(--error)'
    default:
      return 'var(--muted)'
  }
}

export function ConnectedInvestigationListPage() {
  const { t, i18n } = useTranslation()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const [statusFilter, setStatusFilter] = useState('')
  const [order, setOrder] = useState<'desc' | 'asc'>('desc')
  const [complaintIdInput, setComplaintIdInput] = useState('')
  const [appliedComplaintId, setAppliedComplaintId] = useState<number | undefined>(undefined)
  const [filterError, setFilterError] = useState<string | null>(null)
  const [pageIndex, setPageIndex] = useState(0)

  const { data, loading, errorKey, reload } = useApiQuery(
    `investigations:${pageIndex}:${statusFilter}:${order}:${appliedComplaintId ?? ''}`,
    (signal) =>
      apiInvestigations.list({
        status: statusFilter || undefined,
        order,
        complaintId: appliedComplaintId,
        skip: pageIndex * PAGE_SIZE,
        limit: PAGE_SIZE,
        signal,
      }),
  )

  const handleApplyComplaint = useCallback(() => {
    setFilterError(null)
    const trimmed = complaintIdInput.trim()
    if (!trimmed) {
      setAppliedComplaintId(undefined)
      setPageIndex(0)
      return
    }
    const parsed = Number.parseInt(trimmed, 10)
    if (Number.isInteger(parsed) && parsed > 0) {
      setAppliedComplaintId(parsed)
      setPageIndex(0)
    } else {
      setFilterError('apiData.errors.validation')
    }
  }, [complaintIdInput])

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.investigations')}
        description={t('apiInvestigations.listDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          <Link className="btn outline" to="/investigations/agents">
            <Activity size={16} aria-hidden="true" />
            {t('shell.agents')}
          </Link>
          {canMutate && (
            <Link className="btn primary" to="/investigations/new">
              <Plus size={16} aria-hidden="true" />
              {t('shell.newInvestigation')}
            </Link>
          )}
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiInvestigations.compatibilityNotice')}</Alert>
      {filterError && <Alert tone="error">{t(filterError)}</Alert>}

      <Card className="shell-panel stack">
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="api-inv-status">{t('apiInvestigations.colStatus')}</label>
            <select
              id="api-inv-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPageIndex(0)
              }}
            >
              <option value="">{t('apiInvestigations.allStatuses')}</option>
              {BACKEND_INVESTIGATION_STATUSES.map((s) => (
                <option key={s} value={s}>{t('apiInvestigations.statuses.' + s)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="api-inv-order">{t('apiInvestigations.sortOrder')}</label>
            <select
              id="api-inv-order"
              value={order}
              onChange={(e) => {
                setOrder(e.target.value === 'asc' ? 'asc' : 'desc')
                setPageIndex(0)
              }}
            >
              <option value="desc">{t('apiInvestigations.newestFirst')}</option>
              <option value="asc">{t('apiInvestigations.oldestFirst')}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="api-inv-cid">{t('apiData.indicators.filterComplaintId')}</label>
            <input
              id="api-inv-cid"
              type="text"
              inputMode="numeric"
              value={complaintIdInput}
              onChange={(e) => setComplaintIdInput(e.target.value)}
              placeholder="e.g. 1"
            />
          </div>
          <Button tone="outline" onClick={handleApplyComplaint}>
            {t('apiData.indicators.applyFilter')}
          </Button>
        </div>

        <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>{t('apiInvestigations.tableHeading')}</h2>
          {data && (
            <small>{t('apiData.complaints.serverTotal', { total: data.total })}</small>
          )}
        </div>

        {loading && <LoadingSpinner />}
        {!loading && errorKey && (
          <div className="stack">
            <Alert tone="error">{t(errorKey)}</Alert>
            <div>
              <Button tone="outline" onClick={reload}>{t('retry')}</Button>
            </div>
          </div>
        )}
        {!loading && !errorKey && data && data.items.length === 0 && (
          <Alert tone="info">{t('apiInvestigations.emptyState')}</Alert>
        )}

        {!loading && !errorKey && data && data.items.length > 0 && (
          <>
            <div className="table-wrap" role="region" aria-label={t('apiInvestigations.tableHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colUid')}</th>
                    <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                    <th scope="col">{t('apiInvestigations.colStatus')}</th>
                    <th scope="col">{t('apiInvestigations.colReviewStatus')}</th>
                    <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    <th scope="col">{t('apiInvestigations.colUpdated')}</th>
                    <th scope="col">{t('apiData.complaints.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((inv) => (
                    <tr key={inv.id}>
                      <td className="conn-mono">
                        <Link to={`/investigations/${encodeURIComponent(inv.id)}`}>
                          {inv.id.slice(0, 12)}…
                        </Link>
                      </td>
                      <td>
                        <Link to={`/complaints/${inv.complaintId}`}>#{inv.complaintId}</Link>
                      </td>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: statusTone(inv.status) }}>
                          {t('apiInvestigations.statuses.' + inv.status)}
                        </span>
                      </td>
                      <td>{inv.reviewStatus}</td>
                      <td>{formatIstDateTime(inv.createdAt, i18n.language)}</td>
                      <td>{formatIstDateTime(inv.updatedAt, i18n.language)}</td>
                      <td>
                        <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                          <Link className="btn outline" to={`/investigations/${encodeURIComponent(inv.id)}`}>
                            {t('apiData.complaints.viewDetails')}
                          </Link>
                          <Link className="btn outline" to={`/investigations/agents?id=${encodeURIComponent(inv.id)}`}>
                            {t('shell.agents')}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <small>
                {t('apiData.pagination', { page: pageIndex + 1, totalPages, total: data.total })}
              </small>
              <div className="row" style={{ gap: '0.5rem' }}>
                <Button tone="outline" disabled={pageIndex === 0} onClick={() => setPageIndex((p) => Math.max(0, p - 1))}>
                  {t('previous')}
                </Button>
                <Button tone="outline" disabled={pageIndex + 1 >= totalPages} onClick={() => setPageIndex((p) => p + 1)}>
                  {t('next')}
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
