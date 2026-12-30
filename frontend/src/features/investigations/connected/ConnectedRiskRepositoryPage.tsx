import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiInvestigations, apiRisk } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INV_TABS = [
  { to: '/investigations', labelKey: 'navSimple.investigations', exact: true },
  { to: '/investigations/risk', labelKey: 'shell.riskAssessment' },
  { to: '/investigations/website-intel', labelKey: 'invSimple.tabs.website' },
]

const PAGE_SIZE = 25

export function ConnectedRiskRepositoryPage() {
  const { t, i18n } = useTranslation()
  const [invSkip, setInvSkip] = useState(0)
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null)
  const [manualComplaintInput, setManualComplaintInput] = useState('')

  const { data: invPage, loading: invLoading, errorKey: invError } = useApiQuery(
    `risk-repo-investigations:${invSkip}`,
    (signal) => apiInvestigations.list({ skip: invSkip, limit: PAGE_SIZE, order: 'desc', signal }),
  )

  const complaintIds = Array.from(
    new Set((invPage?.items ?? []).map((i) => i.complaintId)),
  )
  const activeComplaintId = selectedComplaintId ?? complaintIds[0] ?? null

  const { data: history, loading: histLoading, errorKey: histError } = useApiQuery(
    `risk-repo-history:${activeComplaintId ?? ''}`,
    (signal) => apiRisk.history(activeComplaintId!, signal),
    activeComplaintId !== null,
  )

  const total = invPage?.total ?? 0

  function handleJump() {
    const parsed = Number.parseInt(manualComplaintInput.trim(), 10)
    if (Number.isInteger(parsed) && parsed > 0) {
      setSelectedComplaintId(parsed)
      setManualComplaintInput('')
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.riskAssessment')}
        description={t('apiRisk.repositoryDescription')}
      />
      <Alert tone="info">{t('apiRisk.provisionalNotice')}</Alert>
      <SectionTabs items={INV_TABS} />
      {invLoading && <LoadingSpinner />}
      {!invLoading && invError && <Alert tone="error">{t(invError)}</Alert>}

      {!invLoading && !invError && (
        <Card className="shell-panel stack">
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
            <div className="field" style={{ flex: '1 1 16rem' }}>
              <label htmlFor="api-risk-cid">{t('apiData.indicators.filterComplaintId')}</label>
              <select
                id="api-risk-cid"
                value={activeComplaintId ?? ''}
                onChange={(e) => setSelectedComplaintId(Number(e.target.value))}
                disabled={complaintIds.length === 0 && activeComplaintId === null}
              >
                {activeComplaintId !== null && !complaintIds.includes(activeComplaintId) && (
                  <option value={activeComplaintId}>#{activeComplaintId}</option>
                )}
                {complaintIds.map((cid) => (
                  <option key={cid} value={cid}>Complaint #{cid}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: '0 1 12rem' }}>
              <label htmlFor="api-risk-jump">{t('riskExtra.jumpComplaint')}</label>
              <input
                id="api-risk-jump"
                inputMode="numeric"
                value={manualComplaintInput}
                onChange={(e) => setManualComplaintInput(e.target.value)}
                placeholder="e.g. 42"
              />
            </div>
            <Button tone="outline" disabled={!manualComplaintInput.trim()} onClick={handleJump}>
              {t('evSimple.openCase')}
            </Button>
          </div>

          {total > PAGE_SIZE && (
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <small>{t('apiReviews.pageRange', { from: invSkip + 1, to: Math.min(invSkip + PAGE_SIZE, total), total })}</small>
              <div className="row" style={{ gap: '0.4rem' }}>
                <Button tone="outline" disabled={invSkip === 0} onClick={() => setInvSkip(Math.max(0, invSkip - PAGE_SIZE))}>
                  {t('previous')}
                </Button>
                <Button tone="outline" disabled={invSkip + PAGE_SIZE >= total} onClick={() => setInvSkip(invSkip + PAGE_SIZE)}>
                  {t('next')}
                </Button>
              </div>
            </div>
          )}

          {histLoading && <LoadingSpinner />}
          {!histLoading && histError && <Alert tone="error">{t(histError)}</Alert>}
          {!histLoading && !histError && (!history || history.length === 0) && (
            <Alert tone="info">{t('apiRisk.emptyState')}</Alert>
          )}
          {!histLoading && !histError && history && history.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('apiRisk.historyHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.caseLabel')}</th>
                    <th scope="col">{t('apiRisk.colScore')}</th>
                    <th scope="col">{t('apiRisk.colLevel')}</th>
                    <th scope="col">{t('apiRisk.colFactors')}</th>
                    <th scope="col">{t('apiInvestigations.colReviewStatus')}</th>
                    <th scope="col">{t('apiData.complaints.colCreated')}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry, idx) => (
                    <tr key={`${entry.investigationId}-${idx}`}>
                      <td className="conn-mono">
                        <Link to={`/investigations/${encodeURIComponent(entry.investigationId)}/risk`}>
                          {entry.investigationId.slice(0, 10)}…
                        </Link>
                      </td>
                      <td>{entry.priority.score}</td>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                          {entry.priority.level}
                        </span>
                      </td>
                      <td>{entry.priority.contributions.length}</td>
                      <td>{entry.reviewStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</td>
                      <td>{formatIstDateTime(entry.createdAt, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
