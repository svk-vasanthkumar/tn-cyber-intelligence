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
import { AnalysisLimitations } from './components/AnalysisLimitations'
import { SourceProvenancePanel } from './components/SourceProvenancePanel'
import { SpecialistObservationCard } from './components/SpecialistObservationCard'
import { SpecialistResultHeader } from './components/SpecialistResultHeader'
import { SpecialistResultState } from './components/SpecialistResultState'
import { TargetSelector } from './components/TargetSelector'
import { useSpecialistResult } from './hooks/useSpecialistResult'
import '../../../styles/specialists.css'

export function WebsiteIntelligencePage() {
  const { investigationId = '' } = useParams()
  const { t } = useTranslation()
  const { data, error, loading } = useSpecialistResult(
    investigationId,
    'website',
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

  const targets = data.record?.website ?? []
  const current =
    targets.find((item) => item.targetId === selectedId) ?? targets[0] ?? null

  return (
    <div className="spc-root">
      <SpecialistResultHeader
        investigationId={investigationId}
        title={t('specialists.website.title')}
        subtitle={`${data.investigation.id} · ${t('specialists.website.subtitle')}`}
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
                label: `${item.targetId} · ${defangIndicator(item.host || item.url)}`,
              }))}
              onChange={setSelectedId}
            />

            <Card className="spc-panel">
              <div className="spc-panel-head">
                <h2>{t('specialists.website.url')}</h2>
                <Link
                  to={`/intelligence/indicators/${encodeURIComponent(current.indicatorId)}`}
                >
                  {current.indicatorId}
                </Link>
              </div>
              <div className="spc-defanged">
                {defangIndicator(current.normalizedUrl)}
              </div>
              <dl className="spc-meta-grid">
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.host')}</dt>
                  <dd className="spc-mono">{defangIndicator(current.host || '—')}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.scheme')}</dt>
                  <dd>{current.https ? 'HTTPS' : 'HTTP'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.tls')}</dt>
                  <dd>{t('specialists.website.tlsUnverified')}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.pageTitle')}</dt>
                  <dd>{current.pageTitle ?? '—'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.lang')}</dt>
                  <dd>{current.documentLanguage ?? '—'}</dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.htmlLength')}</dt>
                  <dd>
                    {current.htmlLength !== null
                      ? `${current.htmlLength} chars`
                      : '—'}
                  </dd>
                </div>
                <div className="spc-meta-item">
                  <dt>{t('specialists.website.htmlHash')}</dt>
                  <dd className="spc-mono">
                    {current.htmlSha256
                      ? `${current.htmlSha256.slice(0, 16)}…`
                      : '—'}
                  </dd>
                </div>
              </dl>
              {!current.fixtureAvailable && (
                <Alert tone="warning">{t('specialists.website.noFixture')}</Alert>
              )}
            </Card>

            <Card className="spc-panel">
              <h2>{t('specialists.website.formsTitle')}</h2>
              {current.forms.length === 0 ? (
                <EmptyState title={t('specialists.website.noForms')} />
              ) : (
                <div
                  className="table-wrap"
                  role="region"
                  aria-label={t('specialists.website.formsTitle')}
                  tabIndex={0}
                >
                  <table className="spc-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Method</th>
                        <th scope="col">Action</th>
                        <th scope="col">External</th>
                        <th scope="col">Field categories</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.forms.map((form) => (
                        <tr key={form.index}>
                          <td>{form.index}</td>
                          <td className="spc-mono">{form.method}</td>
                          <td>
                            <span className="spc-defanged">{form.action}</span>
                          </td>
                          <td>{form.externalAction ? 'Yes' : 'No'}</td>
                          <td>
                            {form.fieldCategories.length > 0
                              ? form.fieldCategories.join(', ')
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {(current.externalReferences.length > 0 ||
              current.redirectIndicators.length > 0) && (
              <div className="spc-card-grid">
                <Card className="spc-panel">
                  <h2>{t('specialists.website.externalRefs')}</h2>
                  {current.externalReferences.length === 0 ? (
                    <small>—</small>
                  ) : (
                    <ul className="spc-limits">
                      {current.externalReferences.map((ref, idx) => (
                        <li key={idx} className="spc-mono">
                          {ref}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card className="spc-panel">
                  <h2>{t('specialists.website.redirects')}</h2>
                  {current.redirectIndicators.length === 0 ? (
                    <small>—</small>
                  ) : (
                    <ul className="spc-limits">
                      {current.redirectIndicators.map((ref, idx) => (
                        <li key={idx} className="spc-mono">
                          {ref}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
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

            {current.htmlExcerpt && (
              <Card className="spc-panel">
                <h2>{t('specialists.website.sourceTitle')}</h2>
                <pre
                  className="spc-code-block"
                  tabIndex={0}
                  aria-label={t('specialists.website.sourceTitle')}
                >
                  <code>{current.htmlExcerpt}</code>
                </pre>
              </Card>
            )}

            <SourceProvenancePanel provenance={current.provenance} />
            <AnalysisLimitations items={current.limitations} />
          </>
        )
      )}
    </div>
  )
}
