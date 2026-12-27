import { Globe, Landmark, Layers, MessageSquareText, Network } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { SpecialistAgent } from '../../../types/domain/models'
import {
  Alert,
  Card,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { DashboardStatCard } from '../../dashboard/components/DashboardStatCard'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { availabilityTone } from './components/availability'
import { SpecialistResultHeader } from './components/SpecialistResultHeader'
import { useIntelligenceOverview } from './hooks/useSpecialistResult'
import '../../../styles/specialists.css'

const agentOrder: SpecialistAgent[] = ['website', 'domain', 'payment', 'context']

function agentIcon(agent: SpecialistAgent) {
  switch (agent) {
    case 'website':
      return Globe
    case 'domain':
      return Network
    case 'payment':
      return Landmark
    case 'context':
      return MessageSquareText
  }
}

export function IntelligenceOverviewPage() {
  const { investigationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { data, error, loading } = useIntelligenceOverview(investigationId)

  if (loading && !data) {
    return (
      <div className="spc-root">
        <Card className="spc-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="spc-root">
        <Card className="spc-panel">
          <ErrorState title={error?.status === 404 ? '404' : t('failed')}>
            <p>{error ? t(error.translationKey) : t('mock.errors.not_found')}</p>
            <Link className="btn primary" to="/investigations">
              {t('investigations.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  return (
    <div className="spc-root">
      <SpecialistResultHeader
        investigationId={investigationId}
        title={t('specialists.overviewTitle')}
        subtitle={`${data.investigation.id} · ${data.sourceReference} · ${data.ownerName}`}
        showOverviewBack={false}
      />

      {data.hasLegacyFindingsOnly && (
        <Alert tone="warning">{t('specialists.legacyNotice')}</Alert>
      )}
      {data.fallbackUsed && (
        <Alert tone="warning">{t('specialists.context.fallbackNotice')}</Alert>
      )}

      <div className="spc-stats">
        <DashboardStatCard
          label={t('agents.summary.completed')}
          value={`${data.completedSpecialists}/4`}
          icon={Layers}
          accent="primary"
        />
        <DashboardStatCard
          label={t('specialists.observations')}
          value={data.totalObservations}
          icon={MessageSquareText}
        />
        <DashboardStatCard
          label={t('specialists.sources')}
          value={data.totalSources}
          icon={Globe}
        />
        <DashboardStatCard
          label={t('specialists.context.mode')}
          value={
            data.fallbackUsed
              ? t('agents.fallbackBadge')
              : t('agents.simulatedBadge')
          }
          icon={Network}
          accent={data.fallbackUsed ? 'warning' : 'success'}
        />
      </div>

      <div className="spc-card-grid">
        {agentOrder.map((agent) => {
          const slot = data.slots[agent]
          const Icon = agentIcon(agent)
          return (
            <Card key={agent} className="spc-panel">
              <div className="spc-panel-head">
                <div className="row">
                  <Icon size={18} aria-hidden="true" />
                  <h2>{t('agents.names.' + agent)}</h2>
                </div>
                <span
                  className="spc-badge"
                  style={{ ['--tone' as string]: availabilityTone(slot.availability) }}
                >
                  {t('specialists.availability.' + slot.availability)}
                </span>
              </div>
              <p>{t('agents.descriptions.' + agent)}</p>
              <dl className="spc-meta-grid">
                <div className="spc-meta-item">
                  <dt>{t('specialists.sources')}</dt>
                  <dd>{slot.sourceCount}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.observations')}</dt>
                  <dd>{slot.observationCount}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.provenance.analyzedAt')}</dt>
                  <dd>
                    {slot.analyzedAt
                      ? formatIstDateTime(slot.analyzedAt, i18n.language)
                      : '—'}
                  </dd>
                </div>
              </dl>
              {slot.fallbackReason && (
                <Alert tone="warning">
                  {t('agents.fallbackReasons.' + slot.fallbackReason, {
                    defaultValue: slot.fallbackReason,
                  })}
                </Alert>
              )}
              <div className="row">
                <Link className="btn primary" to={slot.route}>
                  {t('specialists.openWorkspace')}
                </Link>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
