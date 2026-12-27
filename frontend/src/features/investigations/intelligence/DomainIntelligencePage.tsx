import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { AnalysisLimitations } from './components/AnalysisLimitations'
import { SourceProvenancePanel } from './components/SourceProvenancePanel'
import { SpecialistObservationCard } from './components/SpecialistObservationCard'
import { SpecialistResultHeader } from './components/SpecialistResultHeader'
import { SpecialistResultState } from './components/SpecialistResultState'
import { TargetSelector } from './components/TargetSelector'
import { useSpecialistResult } from './hooks/useSpecialistResult'
import '../../../styles/specialists.css'

export function DomainIntelligencePage() {
  const { investigationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { data, error, loading } = useSpecialistResult(
    investigationId,
    'domain',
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

  const targets = data.record?.domain?.targets ?? []
  const infraGroups = data.record?.domain?.sharedInfrastructure ?? []
  const current =
    targets.find((item) => item.targetId === selectedId) ?? targets[0] ?? null

  return (
    <div className="spc-root">
      <SpecialistResultHeader
        investigationId={investigationId}
        title={t('specialists.domain.title')}
        subtitle={`${data.investigation.id} · ${t('specialists.domain.subtitle')}`}
        availability={data.availability}
      />

      {!data.record || targets.length === 0 ? (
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
        current && (
          <>
            <TargetSelector
              value={current.targetId}
              options={targets.map((item) => ({
                id: item.targetId,
                label: `${item.targetId} · ${defangIndicator(item.host)}`,
              }))}
              onChange={setSelectedId}
            />

            <Card className="spc-panel">
              <div className="spc-panel-head">
                <h2>{t('specialists.domain.host')}</h2>
                <Link
                  to={`/intelligence/indicators/${encodeURIComponent(current.indicatorId)}`}
                >
                  {current.indicatorId}
                </Link>
              </div>
              <div className="spc-defanged">{defangIndicator(current.host)}</div>
              <dl className="spc-meta-grid">
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.parent')}</dt>
                  <dd className="spc-mono">{current.parentEstimate ?? '—'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.subdomain')}</dt>
                  <dd className="spc-mono">{current.subdomain ?? '—'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.registrar')}</dt>
                  <dd>{current.registrar ?? '—'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.registered')}</dt>
                  <dd>
                    {current.registrationDate
                      ? formatIstDateTime(current.registrationDate, i18n.language)
                      : '—'}
                  </dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.expires')}</dt>
                  <dd>
                    {current.expirationDate
                      ? formatIstDateTime(current.expirationDate, i18n.language)
                      : '—'}
                  </dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.age')}</dt>
                  <dd>
                    {current.ageDays !== null
                      ? `${current.ageDays} days`
                      : t('specialists.domain.ageUnavailable')}
                  </dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.asn')}</dt>
                  <dd className="spc-mono">
                    {current.asn ? `AS${current.asn}` : '—'}
                  </dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.domain.hosting')}</dt>
                  <dd>{current.hosting ?? '—'}</dd>
                </div>
              </dl>
            </Card>

            <Card className="spc-panel">
              <h2>{t('specialists.domain.dnsTitle')}</h2>
              {current.dnsRecords.length === 0 ? (
                <EmptyState title="No synthetic DNS records available." />
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  aria-label={t('specialists.domain.dnsTitle')}
                  tabIndex={0}
                >
                  <table className="spc-table">
                    <thead>
                      <tr>
                        <th scope="col">Type</th>
                        <th scope="col">Value</th>
                        <th scope="col">Classification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.dnsRecords.map((rec, idx) => (
                        <tr key={idx}>
                          <td className="spc-mono">{rec.type}</td>
                          <td className="spc-mono">{defangIndicator(rec.value)}</td>
                          <td>{rec.classification ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="spc-panel">
              <h2>{t('specialists.domain.tlsTitle')}</h2>
              {!current.tls.available ? (
                <Alert tone="info">{t('specialists.domain.tlsUnavailable')}</Alert>
              ) : (
                <dl className="spc-meta-grid">
                  <div className="spc-meta-item">
                    <dt>Issuer</dt>
                    <dd>{current.tls.issuer ?? '—'}</dd>
                  </div>
                  <div className="spc-meta-item">
                    <dt>Subject</dt>
                    <dd className="spc-mono">{current.tls.subject ?? '—'}</dd>
                  </div>
                  <div className="spc-meta-item">
                    <dt>Valid from</dt>
                    <dd>
                      {current.tls.validFrom
                        ? formatIstDateTime(current.tls.validFrom, i18n.language)
                        : '—'}
                    </dd>
                  </div>
                  <div className="spc-meta-item">
                    <dt>Valid to</dt>
                    <dd>
                      {current.tls.validTo
                        ? formatIstDateTime(current.tls.validTo, i18n.language)
                        : '—'}
                    </dd>
                  </div>
                </dl>
              )}
            </Card>

            <Card className="spc-panel">
              <div className="spc-panel-head">
                <h2>{t('specialists.domain.infraTitle')}</h2>
                <Link to="/intelligence/graph">
                  {t('intelligence.correlation.openGraph')}
                </Link>
              </div>
              {infraGroups.length === 0 ? (
                <small>{t('specialists.domain.infraEmpty')}</small>
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  aria-label={t('specialists.domain.infraTitle')}
                  tabIndex={0}
                >
                  <table className="spc-table">
                    <thead>
                      <tr>
                        <th scope="col">Kind</th>
                        <th scope="col">Shared key</th>
                        <th scope="col">Hosts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {infraGroups.map((group) => (
                        <tr key={`${group.kind}:${group.sharedKey}`}>
                          <td>{group.kind}</td>
                          <td className="spc-mono">
                            {defangIndicator(group.sharedKey)}
                          </td>
                          <td className="spc-mono">
                            {group.hosts.map(defangIndicator).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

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
        )
      )}
    </div>
  )
}
