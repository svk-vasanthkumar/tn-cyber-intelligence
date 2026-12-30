import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { RefreshCw, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiComplaints, apiIndicators, apiInvestigations } from '../../../services'
import {
  defangApiIndicator,
  encodeApiIndicatorKey,
  type ApiExtractionResult,
} from '../../../services/http/mappers/indicators'
import { useAuth } from '../../../store/auth'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { GuidedWorkflow, type WorkflowStage } from '../../../components/common/GuidedWorkflow'
import { apiErrorTranslationKey, canMutateApiData } from './apiErrorText'
import '../../../styles/connection.css'

const ACRONYMS = new Set(['upi', 'url', 'ip', 'dns', 'tls', 'html', 'qr', 'kyc', 'id', 'ncrp'])
function humanize(raw: string): string {
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((p) => (ACRONYMS.has(p.toLowerCase()) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
    .join(' ')
}

export function ConnectedComplaintDetailPage() {
  const { t, i18n } = useTranslation()
  const { complaintId: rawId } = useParams<{ complaintId: string }>()
  const parsedId = Number.parseInt(rawId ?? '', 10)
  const validId =
    Number.isInteger(parsedId) &&
    parsedId > 0 &&
    String(parsedId) === (rawId ?? '').trim()

  const officer = useAuth((s) => s.officer)
  const canMutate = canMutateApiData(officer?.role)
  const scopeKey = `${officer?.id ?? ''}:${rawId ?? ''}`

  const [extracting, setExtracting] = useState(false)
  const [extractResult, setExtractResult] = useState<{
    scopeKey: string
    result: ApiExtractionResult
  } | null>(null)
  const [extractError, setExtractError] = useState<{
    scopeKey: string
    key: string
  } | null>(null)

  const { data, loading, errorKey, reload } = useApiQuery(
    `complaint-detail:${parsedId}`,
    (signal) =>
      Promise.all([
        apiComplaints.get(parsedId, signal),
        apiIndicators.list({ complaintId: parsedId, limit: 100, signal }),
        apiInvestigations.list({ complaintId: parsedId, limit: 5, signal }).catch(() => null),
      ]).then(([complaint, indicators, invPage]) => ({ complaint, indicators, invPage })),
    validId,
  )

  const handleExtract = useCallback(async () => {
    if (!validId || extracting || !canMutate) return
    const startScope = `${useAuth.getState().officer?.id ?? ''}:${rawId ?? ''}`
    setExtracting(true)
    setExtractError(null)
    setExtractResult(null)
    try {
      const res = await apiIndicators.extract(parsedId)
      if (`${useAuth.getState().officer?.id ?? ''}:${rawId ?? ''}` !== startScope) return
      setExtractResult({ scopeKey: startScope, result: res })
      reload()
    } catch (err) {
      if (`${useAuth.getState().officer?.id ?? ''}:${rawId ?? ''}` !== startScope) return
      setExtractError({ scopeKey: startScope, key: apiErrorTranslationKey(err) })
    } finally {
      if (`${useAuth.getState().officer?.id ?? ''}:${rawId ?? ''}` === startScope) {
        setExtracting(false)
      }
    }
  }, [validId, parsedId, extracting, canMutate, rawId, reload])

  const visibleError = validId ? errorKey : 'apiData.errors.notFound'
  const visibleExtractResult =
    extractResult?.scopeKey === scopeKey ? extractResult.result : null
  const visibleExtractError =
    extractError?.scopeKey === scopeKey ? extractError.key : null
  const complaint = data?.complaint ?? null
  const indicators = data?.indicators ?? null
  const latestInv = data?.invPage?.items[0] ?? null

  const extracted = complaint?.status === 'extracted'
  const stages: WorkflowStage[] = complaint
    ? [
        { id: 'register', state: 'done' },
        { id: 'extract', state: extracted ? 'done' : 'current' },
        {
          id: 'connections',
          state: extracted ? 'done' : 'pending',
          to: extracted ? '/intelligence/correlation' : undefined,
        },
        {
          id: 'investigate',
          state: latestInv
            ? latestInv.status === 'completed' || latestInv.status === 'partial'
              ? 'done'
              : latestInv.status === 'failed'
                ? 'failed'
                : 'running'
            : extracted
              ? 'current'
              : 'pending',
          to: latestInv
            ? `/investigations/${encodeURIComponent(latestInv.id)}`
            : canMutate && extracted
              ? `/investigations/new?complaintId=${parsedId}`
              : undefined,
        },
        { id: 'findings', state: latestInv && (latestInv.status === 'completed' || latestInv.status === 'partial') ? 'done' : 'pending' },
        { id: 'review', state: latestInv && (latestInv.reviewStatus === 'approved' || latestInv.reviewStatus === 'returned') ? 'done' : 'pending' },
        { id: 'report', state: 'pending', to: latestInv ? `/reports/${encodeURIComponent(latestInv.id)}` : undefined },
      ]
    : []

  const nextAction =
    complaint && canMutate
      ? !extracted
        ? {
            label: extracting ? t('apiData.complaints.extracting') : t('apiData.complaints.extractSingle'),
            onClick: () => void handleExtract(),
            disabled: extracting,
          }
        : latestInv
          ? {
              label: t('cmpSimple.openInvestigation'),
              to: `/investigations/${encodeURIComponent(latestInv.id)}`,
            }
          : {
              label: t('shell.newInvestigation'),
              to: `/investigations/new?complaintId=${parsedId}`,
            }
      : undefined

  return (
    <div className="stack">
      <PageHeader
        title={complaint ? complaint.complaintRef : t('complaints.complaintDetails')}
        description={t('apiData.complaints.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/complaints">
            {t('apiData.complaints.backToList')}
          </Link>
          {validId && (
            <Button tone="outline" disabled={loading} onClick={reload}>
              <RefreshCw size={16} aria-hidden="true" />
              {t('complaints.refresh')}
            </Button>
          )}
          {validId && canMutate && extracted && (
            <Button
              tone="outline"
              disabled={extracting || loading}
              onClick={() => void handleExtract()}
            >
              <Sparkles size={16} aria-hidden="true" />
              {extracting
                ? t('apiData.complaints.extracting')
                : t('apiData.complaints.extractSingle')}
            </Button>
          )}
        </div>
      </PageHeader>

      {loading && <LoadingSpinner />}
      {!loading && visibleError && <Alert tone="error">{t(visibleError)}</Alert>}

      {!loading && !visibleError && complaint && (
        <>
          <GuidedWorkflow stages={stages} nextAction={nextAction} />
          {visibleExtractError && <Alert tone="error">{t(visibleExtractError)}</Alert>}
          {visibleExtractResult && (
            <Alert tone="success">
              {t('apiData.complaints.extractSingleSummary', {
                detected: visibleExtractResult.totalDetected,
                saved: visibleExtractResult.newlySaved,
                duplicates: visibleExtractResult.duplicates,
              })}
            </Alert>
          )}

          <Card className="shell-panel stack">
            <h2>{t('apiData.complaints.recordHeading')}</h2>
            <dl className="conn-kv">
              <div>
                <dt>{t('apiData.complaints.colRef')}</dt>
                <dd className="conn-mono">{complaint.complaintRef}</dd>
              </div>
              <div>
                <dt>{t('apiData.complaints.colStatus')}</dt>
                <dd>
                  <span
                    className="conn-badge"
                    style={{
                      ['--tone' as string]:
                        complaint.status === 'extracted'
                          ? 'var(--success)'
                          : 'var(--warning)',
                    }}
                  >
                    {t('apiData.statuses.' + complaint.status)}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('apiData.complaints.colCategory')}</dt>
                <dd>{complaint.category ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('apiData.complaints.colSource')}</dt>
                <dd>{humanize(complaint.source)}</dd>
              </div>
              <div>
                <dt>{t('apiData.complaints.colCreated')}</dt>
                <dd>{formatIstDateTime(complaint.createdAt, i18n.language)}</dd>
              </div>
            </dl>
            <div className="stack" style={{ gap: '0.35rem' }}>
              <h3>{t('complaintForm.narrativeLabel')}</h3>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--ink)' }}>
                {complaint.description}
              </p>
            </div>
            {complaint.sourceMetadata && Object.keys(complaint.sourceMetadata).length > 0 && (
              <div className="stack" style={{ gap: '0.5rem' }}>
                <h3>{t('cmpSimple.originalInfoHeading')}</h3>
                <dl className="conn-kv">
                  {Object.entries(complaint.sourceMetadata)
                    .filter(([key]) => key !== 'original_narrative')
                    .map(([key, val]) => (
                      <div key={key}>
                        <dt>{humanize(key)}</dt>
                        <dd style={{ overflowWrap: 'anywhere' }}>
                          {val === null || val === undefined || val === ''
                            ? '—'
                            : typeof val === 'object'
                              ? JSON.stringify(val)
                              : String(val)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
            )}
          </Card>

          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>{t('apiData.indicators.heading')}</h2>
              {indicators && (
                <small>
                  {t('apiData.indicators.occurrenceTotal', {
                    shown: indicators.items.length,
                    total: indicators.total,
                  })}
                </small>
              )}
            </div>

            {indicators && indicators.items.length === 0 && (
              <Alert tone="info">{t('apiData.indicators.emptyForComplaint')}</Alert>
            )}

            {indicators && indicators.items.length > 0 && (
              <div
                className="table-wrap"
                role="region"
                aria-label={t('apiData.indicators.heading')}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiData.indicators.colType')}</th>
                      <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                      <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indicators.items.map((ind) => {
                      const norm = ind.normalizedValue ?? ind.value
                      const key = encodeApiIndicatorKey(ind.indicatorType, norm)
                      return (
                        <tr key={ind.id}>
                          <td>{humanize(ind.indicatorType)}</td>
                          <td className="conn-mono">
                            <Link to={`/intelligence/indicators/${encodeURIComponent(key)}`}>
                              {defangApiIndicator(norm)}
                            </Link>
                          </td>
                          <td>{formatIstDateTime(ind.createdAt, i18n.language)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
