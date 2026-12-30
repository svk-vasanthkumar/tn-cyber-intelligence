import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiInvestigations, apiRisk } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INV_TABS = [
  { to: '/investigations', labelKey: 'navSimple.investigations', exact: true },
  { to: '/investigations/risk', labelKey: 'shell.riskAssessment' },
  { to: '/investigations/website-intel', labelKey: 'invSimple.tabs.website' },
]

export function ConnectedRiskRepositoryPage() {
  const { t, i18n } = useTranslation()
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null)

  const { data: invPage, loading: invLoading, errorKey: invError } = useApiQuery(
    'risk-repo-investigations',
    (signal) => apiInvestigations.list({ skip: 0, limit: 50, order: 'desc', signal }),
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

      {!invLoading && !invError && complaintIds.length === 0 && (
        <Alert tone="info">{t('apiRisk.emptyState')}</Alert>
      )}

      {!invLoading && !invError && complaintIds.length > 0 && (
        <Card className="shell-panel stack">
          <div className="field">
            <label htmlFor="api-risk-cid">{t('apiData.indicators.filterComplaintId')}</label>
            <select
              id="api-risk-cid"
              value={activeComplaintId ?? ''}
              onChange={(e) => setSelectedComplaintId(Number(e.target.value))}
            >
              {complaintIds.map((cid) => (
                <option key={cid} value={cid}>#{cid}</option>
              ))}
            </select>
          </div>

          {histLoading && <LoadingSpinner />}
          {!histLoading && histError && <Alert tone="error">{t(histError)}</Alert>}
          {!histLoading && !histError && history && history.length === 0 && (
            <Alert tone="info">{t('apiRisk.emptyState')}</Alert>
          )}
          {!histLoading && !histError && history && history.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('apiRisk.historyHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('apiInvestigations.colUid')}</th>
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
                          {entry.investigationId.slice(0, 12)}…
                        </Link>
                      </td>
                      <td>{entry.priority.score}</td>
                      <td>
                        <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                          {entry.priority.level}
                        </span>
                      </td>
                      <td>{entry.priority.contributions.length}</td>
                      <td>{entry.reviewStatus}</td>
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
