import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { AnalysisLimitations } from './components/AnalysisLimitations'
import { SourceProvenancePanel } from './components/SourceProvenancePanel'
import { SpecialistObservationCard } from './components/SpecialistObservationCard'
import { SpecialistResultHeader } from './components/SpecialistResultHeader'
import { SpecialistResultState } from './components/SpecialistResultState'
import { TargetSelector } from './components/TargetSelector'
import { useSpecialistResult } from './hooks/useSpecialistResult'
import '../../../styles/specialists.css'

export function ContextualAnalysisPage() {
  const { investigationId = '' } = useParams()
  const { t } = useTranslation()
  const { data, error, loading } = useSpecialistResult(
    investigationId,
    'context',
  )
  const [selectedId, setSelectedId] = useState('')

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

  const contextData = data.record?.context
  const items = contextData?.complaints ?? []
  const current =
    items.find((c) => c.complaintId === selectedId) ?? items[0] ?? null

  return (
    <div className="spc-root">
      <SpecialistResultHeader
        investigationId={investigationId}
        title={t('specialists.context.title')}
        subtitle={`${data.investigation.id} · ${t('specialists.context.subtitle')}`}
        availability={data.availability}
      />

      {!data.record || !contextData || !current ? (
        <SpecialistResultState
          investigationId={investigationId}
          availability={
            data.availability === 'available' ||
            data.availability === 'fallback'
              ? 'insufficient'
              : data.availability
          }
          reason={data.execution?.skipReason ?? data.execution?.errorMessage}
        />
      ) : (
        <>
          {current.mode === 'fallback' && (
            <Alert tone="warning">
              {t('specialists.context.fallbackNotice')}
              {current.fallbackReason
                ? ` (${t('agents.fallbackReasons.' + current.fallbackReason, { defaultValue: current.fallbackReason })})`
                : ''}
            </Alert>
          )}

          <TargetSelector
            label={t('specialists.context.selectComplaint')}
            value={current.complaintId}
            options={items.map((item) => ({
              id: item.complaintId,
              label: `${item.complaintReference} (${item.languageHint})`,
            }))}
            onChange={setSelectedId}
          />

          <div className="spc-compare-grid">
            <Card className="spc-panel">
              <div className="spc-panel-head">
                <h2>{t('specialists.context.originalTitle')}</h2>
                <Link
                  to={`/complaints/${encodeURIComponent(current.complaintId)}`}
                >
                  {current.complaintReference}
                </Link>
              </div>
              <div className="spc-narrative">{current.originalNarrative}</div>
              <div className="spc-chips">
                <span className="spc-badge">
                  {t('specialists.context.language')}: {current.languageHint}
                </span>
              </div>
            </Card>

            <Card className="spc-panel">
              <div className="spc-panel-head">
                <h2>{t('specialists.context.analysisTitle')}</h2>
                <span className="spc-badge">
                  {t('agents.modes.' + (current.mode === 'fallback' ? 'fallback' : 'mock'))}
                </span>
              </div>
              <p>{current.summary}</p>
              <dl className="spc-meta-grid">
                <div className="spc-meta-item">
                  <dt>{t('specialists.context.category')}</dt>
                  <dd className="spc-mono">{current.preliminaryCategory}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.context.model')}</dt>
                  <dd className="spc-mono">{current.model}</dd>
                </div>
              </dl>

              <div className="stack">
                <h3>{t('specialists.context.patterns')}</h3>
                {current.flags.length === 0 ? (
                  <small>{t('specialists.context.noPatterns')}</small>
                ) : (
                  <div className="spc-chips">
                    {current.flags.map((flag) => (
                      <span key={flag} className="spc-badge">
                        {t('specialists.flags.context.' + flag)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {current.mode !== 'fallback' && (
                <dl className="spc-meta-grid">
                  <div className="spc-meta-item">
                    <dt>{t('specialists.context.actions')}</dt>
                    <dd>
                      {current.requestedActions.length > 0
                        ? current.requestedActions.join(', ')
                        : '—'}
                    </dd>
                  </div>
                  <div className="spc-meta-item">
                    <dt>{t('specialists.context.channels')}</dt>
                    <dd>
                      {current.mentionedChannels.length > 0
                        ? current.mentionedChannels.join(', ')
                        : '—'}
                    </dd>
                  </div>
                  <div className="spc-meta-item">
                    <dt>{t('specialists.context.mechanisms')}</dt>
                    <dd>
                      {current.paymentMechanisms.length > 0
                        ? current.paymentMechanisms.join(', ')
                        : '—'}
                    </dd>
                  </div>
                </dl>
              )}

              {current.missingInformation.length > 0 && (
                <div className="stack">
                  <h3>{t('specialists.context.missing')}</h3>
                  <ul className="spc-limits">
                    {current.missingInformation.map((msg, idx) => (
                      <li key={idx}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          {current.mentionedIndicators.length > 0 && (
            <Card className="spc-panel">
              <h2>{t('shell.indicators')}</h2>
              <div className="spc-chips">
                {current.mentionedIndicators.map((ind, idx) => (
                  <span key={idx} className="spc-defanged">
                    {ind}
                  </span>
                ))}
              </div>
            </Card>
          )}

          {contextData.aggregatePatterns.length > 0 && (
            <Card className="spc-panel">
              <h2>{t('specialists.context.aggregateTitle')}</h2>
              <div className="spc-chips">
                {contextData.aggregatePatterns.map((flag) => (
                  <span key={flag} className="spc-badge">
                    {t('specialists.flags.context.' + flag, {
                      defaultValue: flag,
                    })}
                  </span>
                ))}
              </div>
            </Card>
          )}

          <Card className="spc-panel">
            <h2>
              {t('specialists.observations')} ({current.observations.length})
            </h2>
            {current.observations.length === 0 ? (
              <EmptyState title={t('specialists.noObservations')} />
            ) : (
              <div className="spc-obs-list">
                {current.observations.map((obs) => (
                  <SpecialistObservationCard key={obs.id} observation={obs} />
                ))}
              </div>
            )}
          </Card>

          <SourceProvenancePanel provenance={current.provenance} />
          <AnalysisLimitations items={current.limitations} />
        </>
      )}
    </div>
  )
}
