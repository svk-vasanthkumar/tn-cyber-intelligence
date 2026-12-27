import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type {
  RiskAssessment,
  RiskDimension,
} from '../../../../types/domain/models'
import { Card, EmptyState } from '../../../../components/ui/Display'
import { RISK_DIMENSIONS } from '../../../../services/mock/risk/configuration'

const specialistRouteAgents = new Set(['website', 'domain', 'payment', 'context'])

export function RiskContributionBreakdown({
  assessment,
  investigationId,
}: {
  assessment: RiskAssessment
  investigationId: string
}) {
  const { t } = useTranslation()
  const contributions = assessment.contributions ?? []
  const dimensions = assessment.dimensions

  return (
    <div className="rsk-root">
      {dimensions && (
        <Card className="rsk-panel">
          <h2>{t('riskAssessments.dimensionsTitle')}</h2>
          <div className="stack">
            {RISK_DIMENSIONS.map((dim: RiskDimension) => {
              const val = dimensions[dim]
              const width = val !== null ? Math.min(100, val) : 0
              return (
                <div key={dim} className="rsk-bar-row">
                  <strong className="rsk-mono">{dim}</strong>
                  <div
                    className="rsk-dim-track"
                    role="progressbar"
                    aria-label={dim}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={val ?? 0}
                  >
                    <div
                      className="rsk-dim-fill"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="rsk-num rsk-mono">
                    {val !== null ? `${val}` : 'N/A'}
                  </span>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Card className="rsk-panel">
        <div className="rsk-panel-head">
          <h2>
            {t('riskAssessments.contributions')} ({contributions.length})
          </h2>
          {assessment.rawScore !== undefined && (
            <small className="rsk-mono">
              raw={assessment.rawScore} · final={assessment.score}
            </small>
          )}
        </div>
        {contributions.length === 0 ? (
          assessment.flags.length > 0 ? (
            <div
              className="table-wrap"
              role="region"
              aria-label={t('riskAssessments.contributions')}
              tabIndex={0}
            >
              <table className="rsk-table">
                <thead>
                  <tr>
                    <th scope="col">Reason</th>
                    <th scope="col" className="rsk-num">
                      Points
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {assessment.flags.map((flag, idx) => (
                    <tr key={idx}>
                      <td>{flag.reason}</td>
                      <td className="rsk-num">{flag.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title={t('riskAssessments.noContributions')} />
          )
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('riskAssessments.contributions')}
            tabIndex={0}
          >
            <table className="rsk-table">
              <thead>
                <tr>
                  <th scope="col">Flag code</th>
                  <th scope="col">Dimension</th>
                  <th scope="col">Agent</th>
                  <th scope="col" className="rsk-num">
                    Weight
                  </th>
                  <th scope="col" className="rsk-num">
                    Applied
                  </th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {contributions.map((c) => (
                  <tr key={`${c.dimension}:${c.flagCode}`}>
                    <td className="rsk-mono">{c.flagCode}</td>
                    <td>{c.dimension}</td>
                    <td>
                      {specialistRouteAgents.has(c.agent) ? (
                        <Link
                          to={`/investigations/${encodeURIComponent(investigationId)}/intelligence/${c.agent}`}
                        >
                          {t('agents.names.' + c.agent)}
                        </Link>
                      ) : (
                        t('agents.names.' + c.agent)
                      )}
                    </td>
                    <td className="rsk-num">{c.weight}</td>
                    <td className="rsk-num">{c.points}</td>
                    <td className="rsk-mono">{c.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {assessment.deduplicatedFlags && assessment.deduplicatedFlags.length > 0 && (
        <Card className="rsk-panel">
          <h2>{t('riskAssessments.dedupTitle')}</h2>
          <ul className="spc-limits">
            {assessment.deduplicatedFlags.map((item, idx) => (
              <li key={idx} className="rsk-mono">
                {item}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
