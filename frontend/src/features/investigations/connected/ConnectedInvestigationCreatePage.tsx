import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiComplaints, apiInvestigations } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import { generateInvestigationRequestKey } from '../../../services/http/mappers/investigations'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { apiErrorTranslationKey, canMutateApiData } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner, SearchInput } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

const PAGE_SIZE = 15

export function ConnectedInvestigationCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const role = useAuth((s) => s.officer?.role)
  const canMutate = canMutateApiData(role)

  const preselected = searchParams.get('complaintId') ?? ''
  const [selectedId, setSelectedId] = useState(preselected)
  const [search, setSearch] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [requestKey, setRequestKey] = useState(() => generateInvestigationRequestKey())
  const [submitting, setSubmitting] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [timeoutUncertain, setTimeoutUncertain] = useState(false)

  const { data: complaintPage, loading, errorKey: listErrorKey, reload } = useApiQuery(
    `inv-create-complaints:${pageIndex}:${search.trim()}`,
    (signal) =>
      apiComplaints.list({
        skip: pageIndex * PAGE_SIZE,
        limit: PAGE_SIZE,
        q: search.trim() || undefined,
        signal,
      }),
  )

  const selectedComplaint =
    complaintPage?.items.find((c) => String(c.id) === selectedId.trim()) ?? null

  const totalPages = complaintPage ? Math.max(1, Math.ceil(complaintPage.total / PAGE_SIZE)) : 1

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !canMutate) return
    const parsedId = Number.parseInt(selectedId, 10)
    if (!Number.isInteger(parsedId) || parsedId < 1) {
      setErrorKey('apiData.errors.validation')
      return
    }
    setSubmitting(true)
    setErrorKey(null)
    setTimeoutUncertain(false)
    try {
      const created = await apiInvestigations.create({
        complaintId: parsedId,
        requestKey,
      })
      navigate(`/investigations/${encodeURIComponent(created.id)}`, { replace: true })
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'timeout') {
        setTimeoutUncertain(true)
      }
      setErrorKey(apiErrorTranslationKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.newInvestigation')}
        description={t('invSimple.createSubtitle')}
      >
        <Link className="btn outline" to="/investigations">
          {t('apiInvestigations.backToList')}
        </Link>
      </PageHeader>

      {!canMutate && <Alert tone="warning">{t('apiData.errors.forbidden')}</Alert>}

      <Card className="shell-panel stack">
        {errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {timeoutUncertain && (
          <Alert tone="warning">{t('apiInvestigations.timeoutUncertainNotice')}</Alert>
        )}

        <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="stack" style={{ gap: '0.65rem' }}>
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <strong>{t('apiInvestigations.selectComplaint')} *</strong>
              {complaintPage && (
                <small>{t('apiData.complaints.serverTotal', { total: complaintPage.total })}</small>
              )}
            </div>
            <SearchInput
              label={t('invSimple.searchComplaintPlaceholder')}
              value={search}
              onValue={(val) => {
                setSearch(val)
                setPageIndex(0)
              }}
            />

            {loading && <LoadingSpinner />}
            {!loading && listErrorKey && (
              <div className="stack">
                <Alert tone="error">{t(listErrorKey)}</Alert>
                <div>
                  <Button tone="outline" onClick={reload}>{t('retry')}</Button>
                </div>
              </div>
            )}

            {!loading && !listErrorKey && complaintPage && (
              <>
                {complaintPage.items.length === 0 ? (
                  <Alert tone="info">{t('invSimple.noMatchingComplaints')}</Alert>
                ) : (
                  <div className="picker-list" role="group" aria-label={t('apiInvestigations.selectComplaint')}>
                    {complaintPage.items.map((c) => {
                      const active = String(c.id) === selectedId.trim()
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className="picker-item"
                          aria-pressed={active}
                          disabled={!canMutate || submitting}
                          onClick={() => {
                            setSelectedId(String(c.id))
                            setRequestKey(generateInvestigationRequestKey())
                            setTimeoutUncertain(false)
                          }}
                        >
                          <div>
                            <strong className="conn-mono">{c.complaintRef}</strong>
                            <small style={{ display: 'block' }}>
                              {c.category || t('invSimple.uncategorized')} · #{c.id}
                            </small>
                          </div>
                          <span
                            className="conn-badge"
                            style={{
                              ['--tone' as string]:
                                c.status === 'extracted' ? 'var(--success)' : 'var(--warning)',
                            }}
                          >
                            {t('apiData.statuses.' + c.status)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {complaintPage.total > PAGE_SIZE && (
                  <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                    <small>
                      {t('apiData.pagination', {
                        page: pageIndex + 1,
                        totalPages,
                        total: complaintPage.total,
                      })}
                    </small>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <Button
                        tone="outline"
                        disabled={pageIndex === 0}
                        onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                      >
                        {t('previous')}
                      </Button>
                      <Button
                        tone="outline"
                        disabled={pageIndex + 1 >= totalPages}
                        onClick={() => setPageIndex((p) => p + 1)}
                      >
                        {t('next')}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {selectedComplaint && selectedComplaint.status === 'pending' && (
            <Alert tone="warning">{t('apiInvestigations.pendingComplaintWarning')}</Alert>
          )}

          <details className="adv-details">
            <summary>{t('invSimple.advancedDetails')}</summary>
            <dl className="conn-kv">
              <div>
                <dt>{t('apiInvestigations.requestKeyLabel')}</dt>
                <dd className="conn-mono">{requestKey}</dd>
              </div>
              {selectedId && (
                <div>
                  <dt>{t('apiData.complaints.colId')}</dt>
                  <dd className="conn-mono">#{selectedId}</dd>
                </div>
              )}
            </dl>
          </details>

          <div className="row justify-end" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <Link className="btn outline" to="/investigations">
              {t('cancel')}
            </Link>
            <Button
              type="submit"
              tone="primary"
              loading={submitting}
              disabled={!canMutate || !selectedId}
            >
              {submitting ? t('apiInvestigations.submitting') : t('apiInvestigations.submitStart')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
