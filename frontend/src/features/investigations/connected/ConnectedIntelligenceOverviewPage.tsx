import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiAgents, apiInvestigationResults, apiInvestigations } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

function toneForState(state: string): string {
  if (state === 'available') return 'var(--success)'
  if (state === 'fallback') return 'var(--warning)'
  if (state === 'failed') return 'var(--error)'
  return 'var(--muted)'
}

export function ConnectedIntelligenceOverviewPage() {
  const { t } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()

  const { data, loading, errorKey } = useApiQuery(
    `specialists-overview:${uid}`,
    async (signal) => {
      const [inv, steps] = await Promise.all([
        apiInvestigations.get(uid, signal),
        apiAgents.list(uid, signal),
      ])
      const bundle =
        inv.status === 'completed' || inv.status === 'partial'
          ? await apiInvestigationResults.getSpecialists(uid, signal).catch(() => null)
          : null
      return { inv, steps, bundle }
    },
    Boolean(uid),
  )

  const stepState = (name: string) =>
    data?.steps.find((s) => s.name === name)?.status ?? null

  const cards = [
    {
      id: 'website',
      path: `/investigations/${encodeURIComponent(uid)}/intelligence/website`,
      state: data?.bundle?.websites
        ? 'available'
        : stepState('website') === 'failed' || stepState('website') === 'timeout'
          ? 'failed'
          : 'not_reported',
      count: data?.bundle?.websites?.length ?? null,
    },
    {
      id: 'domain',
      path: `/investigations/${encodeURIComponent(uid)}/intelligence/domain`,
      state: data?.bundle?.domains
        ? 'available'
        : stepState('domain') === 'failed' || stepState('domain') === 'timeout'
          ? 'failed'
          : 'not_reported',
      count: data?.bundle?.domains?.length ?? null,
    },
    {
      id: 'payment',
      path: `/investigations/${encodeURIComponent(uid)}/intelligence/payment`,
      state: data?.bundle?.payment
        ? 'available'
        : stepState('payment') === 'failed' || stepState('payment') === 'timeout'
          ? 'failed'
          : 'not_reported',
      count: data?.bundle?.payment
        ? Object.keys(data.bundle.payment.identifiers).length
        : null,
    },
    {
      id: 'context',
      path: `/investigations/${encodeURIComponent(uid)}/intelligence/context`,
      state: data?.bundle?.context
        ? data.bundle.context.mode === 'fallback'
          ? 'fallback'
          : 'available'
        : stepState('context') === 'failed' || stepState('context') === 'timeout'
          ? 'failed'
          : 'not_reported',
      count: null,
    },
  ]

  return (
    <div className="stack">
      <PageHeader
        title={t('specialists.overviewTitle')}
        description={t('apiSpecialists.overviewDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}`}>
            {t('apiSpecialists.backToInvestigation')}
          </Link>
          <Link className="btn outline" to={`/investigations/${encodeURIComponent(uid)}/risk`}>
            {t('shell.riskAssessment')}
          </Link>
          <Link className="btn outline" to={`/evidence?caseId=${encodeURIComponent(uid)}`}>
            {t('shell.evidence')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiSpecialists.offlineNotice')}</Alert>
      {loading && <LoadingSpinner />}
      {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

      {!loading && !errorKey && data && (
        <>
          {!data.bundle && (
            <Alert tone="warning">{t('apiSpecialists.resultsUnavailableNotice')}</Alert>
          )}
          <div className="conn-grid">
            {cards.map((card) => (
              <Card key={card.id} className="shell-panel stack">
                <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <h2>{t(`apiSpecialists.titles.${card.id}`)}</h2>
                  <span
                    className="conn-badge"
                    style={{ ['--tone' as string]: toneForState(card.state) }}
                  >
                    {t(`apiSpecialists.states.${card.state}`)}
                  </span>
                </div>
                {card.count !== null && (
                  <p>{t('apiSpecialists.recordCount', { count: card.count })}</p>
                )}
                <div>
                  <Link className="btn outline" to={card.path}>
                    {t('apiData.complaints.viewDetails')}
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
