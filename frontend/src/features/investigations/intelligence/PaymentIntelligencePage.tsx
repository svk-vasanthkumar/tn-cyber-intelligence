import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Select } from '../../../components/ui/Controls'
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../../components/ui/Display'
import { indicatorTypeLabel } from '../../dashboard/utils/format'
import { AnalysisLimitations } from './components/AnalysisLimitations'
import { SpecialistObservationCard } from './components/SpecialistObservationCard'
import { SpecialistResultHeader } from './components/SpecialistResultHeader'
import { SpecialistResultState } from './components/SpecialistResultState'
import { useSpecialistResult } from './hooks/useSpecialistResult'
import '../../../styles/specialists.css'

export function PaymentIntelligencePage() {
  const { investigationId = '' } = useParams()
  const { t } = useTranslation()
  const { data, error, loading } = useSpecialistResult(
    investigationId,
    'payment',
  )
  const [typeFilter, setTypeFilter] = useState('')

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

  const payment = data.record?.payment
  const identifiers = (payment?.identifiers ?? []).filter(
    (item) => !typeFilter || item.kind === typeFilter,
  )

  return (
    <div className="spc-root">
      <SpecialistResultHeader
        investigationId={investigationId}
        title={t('specialists.payment.title')}
        subtitle={`${data.investigation.id} · ${t('specialists.payment.subtitle')}`}
        availability={data.availability}
      />

      <Alert tone="warning">{t('specialists.payment.disclaimer')}</Alert>

      {!data.record || !payment ? (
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
          <Card className="spc-panel">
            <dl className="spc-meta-grid">
              <div className="spc-meta-item">
                <dt>{t('specialists.payment.count')}</dt>
                <dd>{payment.identifiers.length}</dd>
              </div>
              <div className="spc-meta-item">
                <dt>{t('specialists.payment.uris')}</dt>
                <dd>{payment.uriCount}</dd>
              </div>
              <div className="spc-meta-item">
                <dt>{t('specialists.payment.shared')}</dt>
                <dd>{payment.sharedHandles.length}</dd>
              </div>
              <div className="spc-meta-item">
                <dt>{t('specialists.payment.accountVerified')}</dt>
                <dd>{t('specialists.payment.unverified')}</dd>
              </div>
            </dl>
          </Card>

          <Card className="spc-panel">
            <div className="spc-panel-head">
              <h2>{t('specialists.payment.count')}</h2>
              <Select
                label={t('specialists.payment.filterType')}
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
              >
                <option value="">{t('specialists.payment.allTypes')}</option>
                <option value="upi">{indicatorTypeLabel('upi', t)}</option>
                <option value="bitcoin_candidate">
                  {indicatorTypeLabel('bitcoin_candidate', t)}
                </option>
                <option value="ethereum_candidate">
                  {indicatorTypeLabel('ethereum_candidate', t)}
                </option>
              </Select>
            </div>

            {identifiers.length === 0 ? (
              <EmptyState title={t('specialists.payment.empty')} />
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label={t('specialists.payment.title')}
                tabIndex={0}
              >
                <table className="spc-table">
                  <thead>
                    <tr>
                      <th scope="col">Type</th>
                      <th scope="col">Defanged identifier</th>
                      <th scope="col">Provider / check</th>
                      <th scope="col" className="spc-num">
                        Occurrences
                      </th>
                      <th scope="col">Shared</th>
                      <th scope="col">Links</th>
                    </tr>
                  </thead>
                  <tbody>
                    {identifiers.map((item) => (
                      <tr key={`${item.kind}:${item.value}`}>
                        <td>{indicatorTypeLabel(item.kind, t)}</td>
                        <td>
                          <span className="spc-defanged">{item.value}</span>
                        </td>
                        <td>
                          {item.checksumStatus ?? item.providerHint}
                        </td>
                        <td className="spc-num">{item.occurrenceCount}</td>
                        <td>
                          {item.sharedAcrossComplaints ? 'Yes' : 'No'}
                        </td>
                        <td>
                          {item.indicatorId && (
                            <Link
                              to={`/intelligence/indicators/${encodeURIComponent(item.indicatorId)}`}
                            >
                              {item.indicatorId}
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {payment.keywords.length > 0 && (
            <Card className="spc-panel">
              <h2>{t('specialists.payment.keywordsTitle')}</h2>
              <div className="spc-chips">
                {payment.keywords.map((kw) => (
                  <span key={kw} className="spc-badge">
                    {kw}
                  </span>
                ))}
              </div>
            </Card>
          )}

          <Card className="spc-panel">
            <h2>
              {t('specialists.observations')} ({data.record.observations.length})
            </h2>
            {data.record.observations.length === 0 ? (
              <EmptyState title={t('specialists.noObservations')} />
            ) : (
              <div className="spc-obs-list">
                {data.record.observations.map((obs) => (
                  <SpecialistObservationCard key={obs.id} observation={obs} />
                ))}
              </div>
            )}
          </Card>

          <AnalysisLimitations items={payment.limitations} />
        </>
      )}
    </div>
  )
}
