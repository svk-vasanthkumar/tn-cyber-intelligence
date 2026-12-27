import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { InvestigationRiskDetail } from '../../../types/domain/models'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { RiskContributionBreakdown } from './components/RiskContributionBreakdown'
import { RiskScoreGauge } from './components/RiskScoreGauge'
import '../../../styles/risk.css'

export function RiskAssessmentPage() {
  const { investigationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [data, setData] = useState<InvestigationRiskDetail | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    void services.risk.detail(investigationId).then(
      (res) => {
        if (cancelled) return
        setData(res)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setData(null)
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [investigationId, revision])

  if (loading && !data) {
    return (
      <div className="rsk-root">
        <Card className="rsk-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="rsk-root">
        <Card className="rsk-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>{error ? t(error.translationKey) : t('mock.errors.not_found')}</p>
            <Link className="btn primary" to="/investigations/risk">
              {t('riskAssessments.backToRepository')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  const { item, policySnapshot } = data
  const assessment = item.assessment

  return (
    <div className="rsk-root">
      <div className="rsk-header">
        <PageHeader
          title={t('riskAssessments.detailTitle')}
          description={`${item.investigation.id} · ${item.sourceReference} · ${item.ownerName}`}
        />
        <div className="rsk-header-actions">
          <Link className="btn outline" to="/investigations/risk">
            <ArrowLeft aria-hidden="true" />
            {t('riskAssessments.backToRepository')}
          </Link>
          <Link
            className="btn outline"
            to={`/investigations/${encodeURIComponent(investigationId)}`}
          >
            <ArrowLeft aria-hidden="true" />
            {t('specialists.backToInvestigation')}
          </Link>
        </div>
      </div>

      <Alert tone="warning">{t('riskAssessments.interpretationBanner')}</Alert>

      {!assessment ? (
        <Card className="rsk-panel">
          <EmptyState
            title={t('riskAssessments.availability.' + item.availability)}
          >
            <Link
              className="btn primary"
              to={`/investigations/agents?investigationId=${encodeURIComponent(investigationId)}`}
            >
              {t('agents.openMonitor')}
            </Link>
          </EmptyState>
        </Card>
      ) : (
        <>
          {item.isHistorical && (
            <Alert tone="info">{t('riskAssessments.historicalNotice')}</Alert>
          )}

          <RiskScoreGauge
            score={assessment.score}
            level={assessment.level}
            thresholds={policySnapshot.thresholds}
            rawScore={assessment.rawScore}
            capped={assessment.capped}
          />

          <Card className="rsk-panel">
            <dl className="rsk-meta-grid">
              <div className="rsk-meta-item">
                <dt>{t('riskAssessments.modelVersion')}</dt>
                <dd className="rsk-mono">
                  {assessment.modelVersion ?? 'legacy-seeded'}
                </dd>
              </div>
              <div className="rsk-meta-item">
                <dt>{t('riskAssessments.coverage')}</dt>
                <dd>
                  {assessment.coverage
                    ? `${assessment.coverage.length}/5`
                    : '—'}
                </dd>
              </div>
              <div className="rsk-meta-item">
                <dt>{t('dashboard.tables.time')}</dt>
                <dd>{formatIstDateTime(assessment.createdAt, i18n.language)}</dd>
              </div>
              <div className="rsk-meta-item">
                <dt>{t('riskAssessments.filters.availability')}</dt>
                <dd>{t('riskAssessments.availability.' + item.availability)}</dd>
              </div>
            </dl>
          </Card>

          <RiskContributionBreakdown
            assessment={assessment}
            investigationId={investigationId}
          />

          {assessment.missing && assessment.missing.length > 0 && (
            <Card className="rsk-panel">
              <h2>{t('riskAssessments.missingTitle')}</h2>
              <ul className="spc-limits">
                {assessment.missing.map((msg, idx) => (
                  <li key={idx} className="rsk-mono">
                    {msg}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {assessment.limitations && assessment.limitations.length > 0 && (
            <Card className="rsk-panel">
              <h2>{t('riskAssessments.limitationsTitle')}</h2>
              <ul className="spc-limits">
                {assessment.limitations.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <Card className="rsk-panel">
        <h2>{t('riskAssessments.policyTitle')}</h2>
        <div
          className="table-wrap"
          role="region"
          aria-label={t('riskAssessments.policyTitle')}
          tabIndex={0}
        >
          <table className="rsk-table">
            <thead>
              <tr>
                <th scope="col">Flag code</th>
                <th scope="col" className="rsk-num">
                  Weight
                </th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(policySnapshot.weights).map(([flag, weight]) => (
                <tr key={flag}>
                  <td className="rsk-mono">{flag}</td>
                  <td className="rsk-num">{weight}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
