import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiInvestigationResults, apiInvestigations, apiRisk } from '../../../services'
import { validateBackendRiskPriorityDto } from '../../../services/http/dto/risk'
import { mapBackendRiskPriorityDto } from '../../../services/http/mappers/risk'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedRiskDetailPage() {
  const { t, i18n } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()

  const { data, loading, errorKey } = useApiQuery(
    `risk-detail:${uid}`,
    async (signal) => {
      const inv = await apiInvestigations.get(uid, signal)
      const [history, bundle] = await Promise.all([
        apiRisk.history(inv.complaintId, signal),
        inv.status === 'completed' || inv.status === 'partial'
          ? apiInvestigationResults.getSpecialists(uid, signal).catch(() => null)
          : Promise.resolve(null),
      ])
      let priority = null
      if (bundle?.riskRaw) {
        try {
          priority = mapBackendRiskPriorityDto(
            validateBackendRiskPriorityDto(bundle.riskRaw),
          )
        } catch {
          priority = null
        }
      }
      if (!priority) {
        priority =
          history.find((h) => h.investigationId === uid)?.priority ?? null
      }
      return { inv, priority, history }
    },
    Boolean(uid),
  )

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.riskAssessment')}
        description={t('apiRisk.detailDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}`}>
            {t('apiSpecialists.backToInvestigation')}
          </Link>
          <Link className="btn outline" to="/investigations/risk">
            {t('apiRisk.backToRepository')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiRisk.provisionalNotice')}</Alert>
      {loading && <LoadingSpinner />}
      {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

      {!loading && !errorKey && data && !data.priority && (
        <Alert tone="info">{t('apiRisk.unavailableForCase')}</Alert>
      )}

      {!loading && !errorKey && data?.priority && (
        <>
          <Card className="shell-panel stack">
            <dl className="conn-kv">
              <div><dt>{t('apiRisk.colScore')}</dt><dd><strong>{data.priority.score} / 100</strong></dd></div>
              <div><dt>{t('apiRisk.colLevel')}</dt><dd><span className="conn-badge" style={{ ['--tone' as string]: 'var(--warning)' }}>{data.priority.level}</span></dd></div>
              <div><dt>{t('apiRisk.colRawTotal')}</dt><dd>{data.priority.rawTotal}{data.priority.capped ? ' (capped)' : ''}</dd></div>
              <div><dt>{t('apiRisk.colVersion')}</dt><dd className="conn-mono">{data.priority.version}</dd></div>
            </dl>
            <p>{data.priority.interpretation}</p>
            <p><strong>{t('apiRisk.colCoverage')}:</strong> {data.priority.coverage.length ? data.priority.coverage.join(', ') : '—'}</p>
            <p><strong>{t('apiRisk.colMissing')}:</strong> {data.priority.missing.length ? data.priority.missing.join(', ') : '—'}</p>
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiRisk.contributionsHeading')}</h2>
            {data.priority.contributions.length === 0 ? (
              <Alert tone="info">{t('apiRisk.noFactors')}</Alert>
            ) : (
              <div className="table-wrap" role="region" aria-label={t('apiRisk.contributionsHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiRisk.colDimension')}</th>
                      <th scope="col">{t('apiRisk.colReason')}</th>
                      <th scope="col">{t('apiRisk.colPoints')}</th>
                      <th scope="col">{t('apiRisk.colReference')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.priority.contributions.map((f, idx) => (
                      <tr key={`${f.dimension}-${f.reason}-${idx}`}>
                        <td>{f.dimension}</td>
                        <td>{f.reason}</td>
                        <td>+{f.points}</td>
                        <td className="conn-mono">{f.reference}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="shell-panel stack">
            <h2>{t('apiRisk.historyHeading')}</h2>
            {data.history.length === 0 ? (
              <Alert tone="info">{t('apiRisk.emptyState')}</Alert>
            ) : (
              <div className="table-wrap" role="region" aria-label={t('apiRisk.historyHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiInvestigations.colUid')}</th>
                      <th scope="col">{t('apiRisk.colScore')}</th>
                      <th scope="col">{t('apiRisk.colLevel')}</th>
                      <th scope="col">{t('apiData.complaints.colCreated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((h, i) => (
                      <tr key={`${h.investigationId}-${i}`}>
                        <td className="conn-mono">
                          <Link to={`/investigations/${encodeURIComponent(h.investigationId)}/risk`}>
                            {h.investigationId.slice(0, 12)}…
                          </Link>
                        </td>
                        <td>{h.priority.score}</td>
                        <td>{h.priority.level}</td>
                        <td>{formatIstDateTime(h.createdAt, i18n.language)}</td>
                      </tr>
                    ))}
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
