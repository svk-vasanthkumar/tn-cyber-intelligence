import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type {
  ClusterOverviewItem,
  ComplaintOverviewItem,
  Investigation,
  InvestigationOverviewItem,
  InvestigationPriority,
  InvestigationScope,
} from '../../types/domain/models'
import {
  INVESTIGATION_LIMITS,
  isActiveInvestigationStatus,
  sameInvestigationScope,
  validateInvestigationConfig,
} from '../../services/mock/investigationValidation'
import { useAuth } from '../../store/auth'
import {
  Button,
  Checkbox,
  Input,
  SearchInput,
  Select,
  Textarea,
} from '../../components/ui/Controls'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { ConfirmDialog } from '../../components/ui/Overlays'
import {
  categoryLabel,
  statusLabel,
  statusTone,
} from '../dashboard/utils/format'
import '../../styles/investigations.css'

type WizardStep = 'source' | 'config' | 'confirm' | 'result'
const stepsOrder: WizardStep[] = ['source', 'config', 'confirm', 'result']

export function InvestigationCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const officer = useAuth((state) => state.officer)
  const [searchParams] = useSearchParams()

  const preSource = searchParams.get('source')
  const preId = searchParams.get('id') ?? ''

  const [step, setStep] = useState<WizardStep>('source')
  const [sourceKind, setSourceKind] = useState<'complaint' | 'cluster'>(
    preSource === 'cluster' ? 'cluster' : 'complaint',
  )
  const [selectedId, setSelectedId] = useState<string>(preId)
  const [sourceSearch, setSourceSearch] = useState('')
  const [title, setTitle] = useState('')
  const [objective, setObjective] = useState('')
  const [priority, setPriority] = useState<InvestigationPriority>('standard')
  const [acknowledged, setAcknowledged] = useState(false)

  const [complaints, setComplaints] = useState<ComplaintOverviewItem[]>([])
  const [clusters, setClusters] = useState<ClusterOverviewItem[]>([])
  const [existingInvs, setExistingInvs] = useState<InvestigationOverviewItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<ServiceError | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [created, setCreated] = useState<Investigation | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const submitLock = useRef(false)
  const stepFocusRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      services.complaints.overview(),
      services.correlation.overview(),
      services.investigations.overview(),
    ]).then(
      ([compRows, cluRows, invRows]) => {
        if (cancelled) return
        setComplaints(compRows)
        setClusters(cluRows)
        setExistingInvs(invRows)
        setLoadError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setLoadError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    stepFocusRef.current?.focus({ preventScroll: true })
  }, [step])

  const selectedComplaint =
    sourceKind === 'complaint'
      ? complaints.find((item) => item.complaint.id === selectedId) ?? null
      : null
  const selectedCluster =
    sourceKind === 'cluster'
      ? clusters.find((item) => item.cluster.id === selectedId) ?? null
      : null
  const hasValidSource = Boolean(selectedComplaint || selectedCluster)

  const currentScope: InvestigationScope | null = useMemo(
    () =>
      hasValidSource
        ? sourceKind === 'complaint'
          ? { kind: 'complaint', complaintId: selectedId }
          : { kind: 'cluster', clusterId: selectedId }
        : null,
    [hasValidSource, sourceKind, selectedId],
  )

  const activeConflict = useMemo(() => {
    if (!currentScope) return null
    return (
      existingInvs.find(
        (item) =>
          isActiveInvestigationStatus(item.investigation.status) &&
          sameInvestigationScope(item.investigation.scope, currentScope),
      ) ?? null
    )
  }, [currentScope, existingInvs])

  const filteredComplaints = useMemo(() => {
    const needle = sourceSearch.trim().toLowerCase()
    if (!needle) return complaints
    return complaints.filter((item) =>
      [
        item.complaint.id,
        item.complaint.reference,
        item.complaint.district,
        item.complaint.category ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [complaints, sourceSearch])

  const filteredClusters = useMemo(() => {
    const needle = sourceSearch.trim().toLowerCase()
    if (!needle) return clusters
    return clusters.filter((item) =>
      [item.cluster.id, ...item.districts]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [clusters, sourceSearch])

  const dirty =
    step !== 'result' &&
    Boolean(selectedId || title.trim() || objective.trim() || priority !== 'standard')

  function goToConfig() {
    if (!hasValidSource) {
      setFormError(t('investigations.wizard.selectSourceRequired'))
      return
    }
    if (activeConflict) {
      setFormError(
        t('investigations.wizard.activeExistsWarning', {
          id: activeConflict.investigation.id,
          status: statusLabel(activeConflict.investigation.status, t),
        }),
      )
      return
    }
    setFormError(null)
    setStep('config')
  }

  function goToConfirm() {
    const fieldErrors = validateInvestigationConfig({
      title,
      objective,
      priority,
    })
    if (Object.keys(fieldErrors).length > 0) {
      setFormError(Object.keys(fieldErrors).join(', '))
      return
    }
    setFormError(null)
    setStep('confirm')
  }

  async function handleSubmit() {
    if (!officer || !currentScope || submitLock.current) return
    if (!acknowledged) {
      setFormError(t('investigations.wizard.acknowledgeRequired'))
      return
    }
    submitLock.current = true
    setSubmitting(true)
    setFormError(null)
    try {
      const record = await services.investigations.start(
        currentScope,
        { officerId: officer.id },
        {
          title: title.trim() || undefined,
          objective: objective.trim() || undefined,
          priority,
        },
      )
      setCreated(record)
      setStep('result')
    } catch (err) {
      if (err instanceof ServiceError) {
        if (err.code === 'conflict' && err.resource) {
          setFormError(
            t('investigations.wizard.activeExistsWarning', {
              id: err.resource,
              status: 'active',
            }),
          )
        } else {
          setFormError(t(err.translationKey))
        }
      } else {
        setFormError(t('mock.errors.internal'))
      }
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const currentIdx = stepsOrder.indexOf(step)
  const linkedComplaintsCount = selectedComplaint
    ? 1
    : selectedCluster
      ? selectedCluster.complaintCount
      : 0
  const linkedIndicatorsCount = selectedComplaint
    ? selectedComplaint.indicatorCount
    : selectedCluster
      ? selectedCluster.sharedIndicatorCount
      : 0

  if (!officer) return null

  return (
    <div className="inv-root">
      <div className="inv-header">
        <div className="inv-header-text">
          <PageHeader
            title={t('shell.newInvestigation')}
            description={t('investigations.wizard.subtitle')}
          />
        </div>
        {step !== 'result' && (
          <Button
            tone="outline"
            onClick={() =>
              dirty ? setConfirmDiscard(true) : navigate('/investigations')
            }
          >
            {t('cancel')}
          </Button>
        )}
      </div>

      <Alert tone="info">{t('investigations.prototypeBanner')}</Alert>

      <ol className="inv-stepper" aria-label={t('shell.newInvestigation')}>
        {stepsOrder.map((key, idx) => (
          <li
            key={key}
            className="inv-step"
            data-state={
              idx < currentIdx
                ? 'done'
                : idx === currentIdx
                  ? 'current'
                  : 'pending'
            }
            aria-current={idx === currentIdx ? 'step' : undefined}
          >
            <span className="inv-step-num" aria-hidden="true">
              {idx + 1}
            </span>
            <span>{t('investigations.wizard.steps.' + key)}</span>
          </li>
        ))}
      </ol>

      <div ref={stepFocusRef} tabIndex={-1}>
        {loading ? (
          <Card className="inv-panel">
            <Skeleton />
            <Skeleton />
          </Card>
        ) : loadError ? (
          <Card className="inv-panel">
            <ErrorState title={t('failed')}>
              <p>{t(loadError.translationKey)}</p>
            </ErrorState>
          </Card>
        ) : (
          <>
            {step === 'source' && (
              <Card className="inv-panel">
                <h2>{t('investigations.wizard.steps.source')}</h2>
                {formError && <Alert tone="error">{formError}</Alert>}

                <div className="inv-form-grid">
                  <Select
                    label={t('investigations.wizard.sourceTypeLabel')}
                    value={sourceKind}
                    onChange={(e) => {
                      setSourceKind(e.target.value as 'complaint' | 'cluster')
                      setSelectedId('')
                      setFormError(null)
                    }}
                  >
                    <option value="complaint">
                      {t('investigations.filters.complaint')}
                    </option>
                    <option value="cluster">
                      {t('investigations.filters.cluster')}
                    </option>
                  </Select>

                  <SearchInput
                    label={t('investigations.wizard.searchSource')}
                    value={sourceSearch}
                    onValue={setSourceSearch}
                  />
                </div>

                {sourceKind === 'cluster' && (
                  <Alert tone="warning">
                    {t('investigations.wizard.clusterPrototypeNote')}
                  </Alert>
                )}

                {activeConflict && (
                  <Alert tone="error">
                    {t('investigations.wizard.activeExistsWarning', {
                      id: activeConflict.investigation.id,
                      status: statusLabel(activeConflict.investigation.status, t),
                    })}{' '}
                    <Link
                      to={`/investigations/${encodeURIComponent(activeConflict.investigation.id)}`}
                    >
                      {t('investigations.wizard.openExisting')}
                    </Link>
                  </Alert>
                )}

                {selectedComplaint &&
                  selectedComplaint.complaint.status === 'pending' && (
                    <Alert tone="warning">
                      {t('investigations.wizard.pendingExtractionNote')}{' '}
                      <Link
                        to={`/complaints/${encodeURIComponent(selectedComplaint.complaint.id)}`}
                      >
                        {selectedComplaint.complaint.reference}
                      </Link>
                    </Alert>
                  )}

                {hasValidSource && linkedIndicatorsCount === 0 && (
                  <Alert tone="warning">
                    {t('investigations.wizard.zeroIndicatorsWarning')}
                  </Alert>
                )}

                <div className="inv-source-list" role="listbox" aria-label={t('investigations.wizard.sourceTypeLabel')}>
                  {sourceKind === 'complaint' ? (
                    filteredComplaints.length === 0 ? (
                      <EmptyState title={t('noResults')} />
                    ) : (
                      filteredComplaints.map((item) => {
                        const c = item.complaint
                        const selected = c.id === selectedId
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className="inv-source-card"
                            data-selected={selected}
                            onClick={() => {
                              setSelectedId(c.id)
                              setFormError(null)
                            }}
                          >
                            <span className="inv-source-main">
                              <strong className="inv-mono">{c.reference}</strong>
                              <small>
                                {c.district} ·{' '}
                                {categoryLabel(c.category ?? 'unclassified', t)}{' '}
                                · {item.indicatorCount} indicators ·{' '}
                                {item.investigationCount} inv.
                              </small>
                            </span>
                            <span
                              className="inv-badge"
                              style={{ ['--tone' as string]: statusTone(c.status) }}
                            >
                              {statusLabel(c.status, t)}
                            </span>
                          </button>
                        )
                      })
                    )
                  ) : filteredClusters.length === 0 ? (
                    <EmptyState title={t('noResults')} />
                  ) : (
                    filteredClusters.map((item) => {
                      const cl = item.cluster
                      const selected = cl.id === selectedId
                      return (
                        <button
                          key={cl.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className="inv-source-card"
                          data-selected={selected}
                          onClick={() => {
                            setSelectedId(cl.id)
                            setFormError(null)
                          }}
                        >
                          <span className="inv-source-main">
                            <strong className="inv-mono">{cl.id}</strong>
                            <small>
                              {item.complaintCount} complaints ·{' '}
                              {item.sharedIndicatorCount} shared indicators ·{' '}
                              {item.districts.join(', ')}
                            </small>
                          </span>
                          <span className="inv-badge">
                            {item.linkedInvestigationCount} inv.
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>

                <div className="inv-step-actions">
                  <span />
                  <Button
                    tone="primary"
                    disabled={!hasValidSource || Boolean(activeConflict)}
                    onClick={goToConfig}
                  >
                    {t('investigations.wizard.next')}
                  </Button>
                </div>
              </Card>
            )}

            {step === 'config' && (
              <Card className="inv-panel">
                <h2>{t('investigations.wizard.steps.config')}</h2>
                {formError && <Alert tone="error">{formError}</Alert>}
                <div className="inv-form-grid">
                  <Input
                    label={t('investigations.wizard.titleLabel')}
                    hint={t('investigations.wizard.titleHint')}
                    maxLength={INVESTIGATION_LIMITS.titleMax}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <Select
                    label={t('investigations.wizard.priorityLabel')}
                    hint={t('investigations.wizard.priorityHint')}
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as InvestigationPriority)
                    }
                  >
                    <option value="standard">
                      {t('investigations.priorities.standard')}
                    </option>
                    <option value="elevated">
                      {t('investigations.priorities.elevated')}
                    </option>
                    <option value="urgent">
                      {t('investigations.priorities.urgent')}
                    </option>
                  </Select>
                </div>
                <Textarea
                  label={t('investigations.wizard.objectiveLabel')}
                  hint={t('investigations.wizard.objectiveHint')}
                  maxLength={INVESTIGATION_LIMITS.objectiveMax}
                  rows={4}
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                />
                <Alert tone="info">
                  {t('investigations.wizard.snapshotNotice')}
                </Alert>
                <div className="inv-step-actions">
                  <Button tone="outline" onClick={() => setStep('source')}>
                    {t('investigations.wizard.back')}
                  </Button>
                  <Button tone="primary" onClick={goToConfirm}>
                    {t('investigations.wizard.next')}
                  </Button>
                </div>
              </Card>
            )}

            {step === 'confirm' && (
              <Card className="inv-panel">
                <h2>{t('investigations.wizard.steps.confirm')}</h2>
                {formError && <Alert tone="error">{formError}</Alert>}
                <dl className="inv-meta-grid">
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.sourceType')}</dt>
                    <dd>
                      {t(
                        sourceKind === 'complaint'
                          ? 'investigations.filters.complaint'
                          : 'investigations.filters.cluster',
                      )}
                    </dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.sourceRef')}</dt>
                    <dd className="inv-mono">
                      {selectedComplaint?.complaint.reference ??
                        selectedCluster?.cluster.id}
                    </dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.owner')}</dt>
                    <dd>{officer.name}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.status')}</dt>
                    <dd>{statusLabel('queued', t)}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('intelligence.correlation.columns.complaints')}</dt>
                    <dd>{linkedComplaintsCount}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('complaints.columns.indicators')}</dt>
                    <dd>{linkedIndicatorsCount}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.wizard.priorityLabel')}</dt>
                    <dd>{t('investigations.priorities.' + priority)}</dd>
                  </div>
                  {title.trim() && (
                    <div className="inv-meta-item">
                      <dt>{t('investigations.wizard.titleLabel')}</dt>
                      <dd>{title.trim()}</dd>
                    </div>
                  )}
                </dl>

                <Checkbox
                  checked={acknowledged}
                  label={t('investigations.wizard.acknowledge')}
                  onChange={(e) => {
                    setAcknowledged(e.target.checked)
                    setFormError(null)
                  }}
                />

                <div className="inv-step-actions">
                  <Button
                    tone="outline"
                    disabled={submitting}
                    onClick={() => setStep('config')}
                  >
                    {t('investigations.wizard.back')}
                  </Button>
                  <Button
                    tone="primary"
                    loading={submitting}
                    onClick={() => void handleSubmit()}
                  >
                    {submitting
                      ? t('investigations.wizard.submitting')
                      : t('investigations.wizard.submit')}
                  </Button>
                </div>
              </Card>
            )}

            {step === 'result' && created && (
              <Card className="inv-panel">
                <div className="row">
                  <CheckCircle2 style={{ color: 'var(--success)' }} aria-hidden="true" />
                  <h2>{t('investigations.wizard.createdTitle')}</h2>
                </div>
                <Alert tone="success">
                  {t('investigations.wizard.createdBody', { id: created.id })}
                </Alert>
                <dl className="inv-meta-grid">
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.id')}</dt>
                    <dd className="inv-mono">{created.id}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.status')}</dt>
                    <dd>{statusLabel(created.status, t)}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.owner')}</dt>
                    <dd>{officer.name}</dd>
                  </div>
                  <div className="inv-meta-item">
                    <dt>{t('investigations.columns.progress')}</dt>
                    <dd>0 / 0</dd>
                  </div>
                </dl>
                <div className="row">
                  <Link
                    className="btn primary"
                    to={`/investigations/${encodeURIComponent(created.id)}`}
                  >
                    {t('investigations.wizard.openInvestigation')}
                  </Link>
                  <Link className="btn outline" to="/investigations">
                    {t('investigations.wizard.backToList')}
                  </Link>
                </div>
              </Card>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title={t('investigations.wizard.unsavedTitle')}
        onClose={() => setConfirmDiscard(false)}
        confirmLabel={t('investigations.wizard.discard')}
        onConfirm={() => navigate('/investigations')}
      >
        <p>{t('investigations.wizard.unsavedBody')}</p>
      </ConfirmDialog>
    </div>
  )
}
