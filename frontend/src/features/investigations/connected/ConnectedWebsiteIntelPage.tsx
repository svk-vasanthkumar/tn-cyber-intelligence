import { useState, type FormEvent } from 'react'
import { Download, Globe, RefreshCw, XCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiCollection, apiProcessing } from '../../../services'
import { triggerBlobDownload } from '../../../services/http/v3Services'
import type {
  DomainCollectionResult,
  WebsiteCollectionResult,
} from '../../../services/http/dto/intelligence'
import type { WebsiteIntelRecord } from '../../../services/http/dto/processing'
import { defangApiIndicator } from '../../../services/http/mappers/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { useAuth } from '../../../store/auth'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INV_TABS = [
  { to: '/investigations', labelKey: 'navSimple.investigations', exact: true },
  { to: '/investigations/risk', labelKey: 'shell.riskAssessment' },
  { to: '/investigations/website-intel', labelKey: 'invSimple.tabs.website' },
]

type Tab = 'records' | 'collection'
const PAGE_SIZE = 25

function riskTone(level: string): string {
  switch (level) {
    case 'Critical':
    case 'High':
      return 'var(--error)'
    case 'Medium':
      return 'var(--warning)'
    default:
      return 'var(--success)'
  }
}

export function ConnectedWebsiteIntelPage() {
  const { t, i18n } = useTranslation()
  const [searchParams] = useSearchParams()
  const officer = useAuth((s) => s.officer)
  const canCollect = officer?.role === 'administrator' || officer?.role === 'investigator'

  const [tab, setTab] = useState<Tab>('records')
  const [complaintIdFilter, setComplaintIdFilter] = useState(searchParams.get('complaintId') ?? '')
  const [domainFilter, setDomainFilter] = useState('')
  const [riskFilter, setRiskFilter] = useState('')
  const [verFilter, setVerFilter] = useState('')
  const [blFilter, setBlFilter] = useState('')
  const [skip, setSkip] = useState(0)
  const [selected, setSelected] = useState<WebsiteIntelRecord | null>(null)
  const [exportErr, setExportErr] = useState<string | null>(null)
  const [exportBusy, setExportBusy] = useState(false)

  // Collection state
  const [siteUrl, setSiteUrl] = useState('')
  const [siteCaseId, setSiteCaseId] = useState('')
  const [siteBusy, setSiteBusy] = useState(false)
  const [siteResult, setSiteResult] = useState<WebsiteCollectionResult | null>(null)
  const [siteErr, setSiteErr] = useState<string | null>(null)

  const [domHost, setDomHost] = useState('')
  const [domBusy, setDomBusy] = useState(false)
  const [domResult, setDomResult] = useState<DomainCollectionResult | null>(null)
  const [domErr, setDomErr] = useState<string | null>(null)

  const [jobErr, setJobErr] = useState<string | null>(null)

  const parsedCid = Number.parseInt(complaintIdFilter.trim(), 10)
  const validCid = Number.isInteger(parsedCid) && parsedCid > 0 ? parsedCid : undefined

  const recordsQuery = useApiQuery(
    `wi:${validCid ?? ''}:${domainFilter}:${riskFilter}:${verFilter}:${blFilter}:${skip}`,
    (signal) =>
      apiProcessing.listWebsiteIntel(
        {
          complaintId: validCid,
          domain: domainFilter.trim() || undefined,
          riskLevel: riskFilter || undefined,
          verificationStatus: verFilter || undefined,
          blacklistStatus: blFilter || undefined,
          skip,
          limit: PAGE_SIZE,
        },
        signal,
      ),
    tab === 'records',
  )

  const jobsQuery = useApiQuery(
    'collection-jobs',
    (signal) => apiCollection.listJobs({ limit: 25 }, signal),
    tab === 'collection',
  )

  async function handleExport(format: 'csv' | 'xlsx' | 'json') {
    if (exportBusy) return
    setExportBusy(true)
    setExportErr(null)
    try {
      const blob = await apiProcessing.exportWebsiteIntel({
        format,
        riskLevel: riskFilter || undefined,
        verificationStatus: verFilter || undefined,
      })
      triggerBlobDownload(blob, `website_intelligence.${format}`)
    } catch (err) {
      setExportErr(apiErrorTranslationKey(err))
    } finally {
      setExportBusy(false)
    }
  }

  async function runSiteCollect(e: FormEvent) {
    e.preventDefault()
    if (!siteUrl.trim() || siteBusy) return
    setSiteBusy(true)
    setSiteErr(null)
    setSiteResult(null)
    try {
      const res = await apiCollection.collectWebsite({
        url: siteUrl.trim(),
        case_id: siteCaseId.trim() || null,
        use_cache: true,
      })
      setSiteResult(res)
      jobsQuery.reload()
    } catch (err) {
      setSiteErr(apiErrorTranslationKey(err))
    } finally {
      setSiteBusy(false)
    }
  }

  async function runDomainCollect(e: FormEvent) {
    e.preventDefault()
    if (!domHost.trim() || domBusy) return
    setDomBusy(true)
    setDomErr(null)
    setDomResult(null)
    try {
      setDomResult(await apiCollection.collectDomain({ host: domHost.trim(), use_cache: true }))
    } catch (err) {
      setDomErr(apiErrorTranslationKey(err))
    } finally {
      setDomBusy(false)
    }
  }

  async function handleCancelJob(jobId: string) {
    setJobErr(null)
    try {
      await apiCollection.cancelJob(jobId)
      jobsQuery.reload()
    } catch (err) {
      setJobErr(apiErrorTranslationKey(err))
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.websiteIntel.title')}
        description={t('v3.websiteIntel.description')}
      />
      <SectionTabs items={INV_TABS} />

      <div className="row" role="tablist" aria-label={t('v3.websiteIntel.title')} style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
        <Button role="tab" aria-selected={tab === 'records'} tone={tab === 'records' ? 'primary' : 'outline'} onClick={() => setTab('records')}>
          {t('v3.websiteIntel.tabs.records')}
        </Button>
        <Button role="tab" aria-selected={tab === 'collection'} tone={tab === 'collection' ? 'primary' : 'outline'} onClick={() => setTab('collection')}>
          {t('v3.websiteIntel.tabs.collection')}
        </Button>
      </div>

      {tab === 'records' && (
        <>
          <Alert tone="info">{t('v3.websiteIntel.distinctScoresNotice')}</Alert>
          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2>{t('v3.websiteIntel.recordsHeading')}</h2>
              <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button tone="outline" disabled={exportBusy} onClick={() => void handleExport('csv')}>
                  <Download size={16} aria-hidden="true" />
                  CSV
                </Button>
                <Button tone="outline" disabled={exportBusy} onClick={() => void handleExport('xlsx')}>
                  <Download size={16} aria-hidden="true" />
                  XLSX
                </Button>
                <Button tone="outline" disabled={exportBusy} onClick={() => void handleExport('json')}>
                  <Download size={16} aria-hidden="true" />
                  JSON
                </Button>
                <Button tone="outline" disabled={recordsQuery.loading} onClick={recordsQuery.reload}>
                  <RefreshCw size={16} aria-hidden="true" />
                  {t('complaints.refresh')}
                </Button>
              </div>
            </div>
            {exportErr && <Alert tone="error">{t(exportErr)}</Alert>}
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div className="field">
                <label htmlFor="wi-cid">{t('apiData.indicators.filterComplaintId')}</label>
                <input id="wi-cid" type="number" min={1} value={complaintIdFilter} onChange={(e) => { setComplaintIdFilter(e.target.value); setSkip(0) }} />
              </div>
              <div className="field">
                <label htmlFor="wi-dom">{t('v3.websiteIntel.colDomain')}</label>
                <input id="wi-dom" value={domainFilter} onChange={(e) => { setDomainFilter(e.target.value); setSkip(0) }} />
              </div>
              <div className="field">
                <label htmlFor="wi-risk">{t('v3.websiteIntel.colRiskLevel')}</label>
                <select id="wi-risk" value={riskFilter} onChange={(e) => { setRiskFilter(e.target.value); setSkip(0) }}>
                  <option value="">{t('apiInvestigations.allStatuses')}</option>
                  {['Low', 'Medium', 'High', 'Critical'].map((lv) => <option key={lv} value={lv}>{lv}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="wi-ver">{t('v3.websiteIntel.colVerification')}</label>
                <select id="wi-ver" value={verFilter} onChange={(e) => { setVerFilter(e.target.value); setSkip(0) }}>
                  <option value="">{t('apiInvestigations.allStatuses')}</option>
                  {['pending', 'accepted', 'rejected', 'modified', 'further_examination', 'benign_false_positive'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="wi-bl">{t('v3.websiteIntel.colBlacklist')}</label>
                <select id="wi-bl" value={blFilter} onChange={(e) => { setBlFilter(e.target.value); setSkip(0) }}>
                  <option value="">{t('apiInvestigations.allStatuses')}</option>
                  {['Confirmed Blacklisted', 'Reported', 'Suspected', 'Not Found', 'Unknown'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            {recordsQuery.loading && <LoadingSpinner />}
            {recordsQuery.errorKey && <Alert tone="error">{t(recordsQuery.errorKey)}</Alert>}
            {recordsQuery.data && recordsQuery.data.items.length === 0 && (
              <Alert tone="info">{t('v3.websiteIntel.emptyRecords')}</Alert>
            )}
            {recordsQuery.data && recordsQuery.data.items.length > 0 && (
              <>
                <div className="table-wrap" role="region" aria-label={t('v3.websiteIntel.recordsHeading')} tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t('v3.websiteIntel.colDomain')}</th>
                        <th scope="col">{t('apiData.indicators.colComplaint')}</th>
                        <th scope="col">{t('v3.websiteIntel.colFraudType')}</th>
                        <th scope="col">{t('v3.websiteIntel.colBlacklist')}</th>
                        <th scope="col">{t('v3.websiteIntel.colWebsiteRisk')}</th>
                        <th scope="col">{t('v3.websiteIntel.colPaymentRisk')}</th>
                        <th scope="col">{t('v3.websiteIntel.colVerification')}</th>
                        <th scope="col">{t('apiData.complaints.colAction')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recordsQuery.data.items.map((rec) => (
                        <tr key={rec.id}>
                          <td className="conn-mono">{defangApiIndicator(rec.domain)}</td>
                          <td><Link to={`/complaints/${rec.complaint_id}`}>#{rec.complaint_id}</Link></td>
                          <td>{rec.fraud_type.replace(/_/g, ' ')}</td>
                          <td>{rec.blacklist_status}</td>
                          <td>
                            <span className="conn-badge" style={{ ['--tone' as string]: riskTone(rec.risk_level) }}>
                              {rec.weighted_risk_score} · {rec.risk_level}
                            </span>
                          </td>
                          <td>{rec.payment_risk_pct}%</td>
                          <td>{rec.verification_status.replace(/_/g, ' ')}</td>
                          <td>
                            <Button tone="outline" onClick={() => setSelected(rec)}>
                              {t('apiData.complaints.viewDetails')}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <small>{t('apiReviews.pageRange', { from: skip + 1, to: Math.min(skip + PAGE_SIZE, recordsQuery.data.total), total: recordsQuery.data.total })}</small>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <Button tone="outline" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>{t('apiReviews.previousPage')}</Button>
                    <Button tone="outline" disabled={skip + PAGE_SIZE >= recordsQuery.data.total} onClick={() => setSkip(skip + PAGE_SIZE)}>{t('apiReviews.nextPage')}</Button>
                  </div>
                </div>
              </>
            )}
          </Card>

          {selected && (
            <Card className="shell-panel stack">
              <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 className="conn-mono">{defangApiIndicator(selected.domain)}</h2>
                <Button tone="outline" onClick={() => setSelected(null)}>{t('cancel')}</Button>
              </div>
              <div className="conn-grid">
                <Card className="shell-panel stack">
                  <strong>{t('v3.websiteIntel.colWebsiteRisk')}</strong>
                  <span style={{ fontSize: '1.5rem', fontWeight: 700 }}>{selected.weighted_risk_score} ({selected.risk_level})</span>
                  <small>{selected.red_flag_count} / {selected.applicable_criteria} flags ({selected.red_flag_pct}%)</small>
                </Card>
                <Card className="shell-panel stack">
                  <strong>{t('v3.websiteIntel.colPaymentRisk')}</strong>
                  <span style={{ fontSize: '1.5rem', fontWeight: 700 }}>{selected.payment_risk_pct}%</span>
                  <small>{t('v3.payment.anonymousLabel')}: {selected.anonymous_transfer ? t('yes') : t('no')} · {t('v3.payment.suspiciousLabel')}: {selected.suspicious_payment ? t('yes') : t('no')}</small>
                </Card>
                <Card className="shell-panel stack">
                  <strong>{t('v3.websiteIntel.colAiConfidence')}</strong>
                  <span style={{ fontSize: '1.5rem', fontWeight: 700 }}>{selected.ai_confidence !== null ? `${Math.round(selected.ai_confidence * 100)}%` : t('phase57.unreported')}</span>
                  <small>{t('v3.websiteIntel.confidenceNote')}</small>
                </Card>
              </div>
              <dl className="conn-kv">
                <div><dt>{t('v3.websiteIntel.originalUrl')}</dt><dd className="conn-mono">{defangApiIndicator(selected.original_url)}</dd></div>
                <div><dt>{t('v3.websiteIntel.finalUrl')}</dt><dd className="conn-mono">{selected.final_url ? defangApiIndicator(selected.final_url) : '—'}</dd></div>
                <div><dt>{t('v3.websiteIntel.colWebsiteType')}</dt><dd>{selected.website_type.replace(/_/g, ' ')}</dd></div>
                <div><dt>{t('v3.websiteIntel.colFraudType')}</dt><dd>{selected.fraud_type.replace(/_/g, ' ')}</dd></div>
                <div><dt>{t('v3.websiteIntel.colBlacklist')}</dt><dd>{selected.blacklist_status} ({selected.blacklist_source ?? '—'})</dd></div>
                <div><dt>{t('apiSpecialists.colAgeDays')}</dt><dd>{selected.domain_age_days ?? '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colHosting')}</dt><dd>{selected.hosting ?? '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colAddresses')}</dt><dd className="conn-mono">{selected.ip_addresses.length ? selected.ip_addresses.join(', ') : '—'}</dd></div>
                <div><dt>{t('v3.payment.methodsLabel')}</dt><dd>{selected.payment_mode.length ? selected.payment_mode.join(', ') : '—'}</dd></div>
                <div><dt>{t('v3.payment.gatewaysLabel')}</dt><dd className="conn-mono">{selected.gateway_domains.length ? selected.gateway_domains.map(defangApiIndicator).join(', ') : '—'}</dd></div>
                <div><dt>{t('v3.websiteIntel.colRecommendedAction')}</dt><dd>{selected.recommended_action}</dd></div>
                <div><dt>{t('v3.websiteIntel.colCapturedAt')}</dt><dd>{selected.evidence_captured_at ? formatIstDateTime(selected.evidence_captured_at, i18n.language) : '—'}</dd></div>
                <div><dt>{t('v3.payment.configVersionLabel')}</dt><dd className="conn-mono">{selected.scoring_config_version ?? 'default'}</dd></div>
                <div><dt>{t('v3.websiteIntel.colEvidence')}</dt><dd>{selected.evidence_available ? `${selected.evidence_ids.length} item(s)` : t('no')}</dd></div>
              </dl>
              {selected.website_red_flags.length > 0 && <p><strong>{t('v3.websiteIntel.websiteFlagsLabel')}:</strong> {selected.website_red_flags.join(', ')}</p>}
              {selected.payment_red_flags.length > 0 && <p><strong>{t('v3.websiteIntel.paymentFlagsLabel')}:</strong> {selected.payment_red_flags.join(', ')}</p>}
              {selected.reviewer_remarks && <p><strong>{t('v3.websiteIntel.reviewerRemarksLabel')}:</strong> {selected.reviewer_remarks}</p>}
            </Card>
          )}
        </>
      )}

      {tab === 'collection' && (
        <>
          <Alert tone="info">{t('v3.collection.disabledPolicyNotice')}</Alert>
          {canCollect && (
            <div className="conn-grid">
              <Card className="shell-panel stack">
                <h2>{t('v3.collection.websiteHeading')}</h2>
                <form className="stack" onSubmit={(e) => void runSiteCollect(e)}>
                  <div className="field">
                    <label htmlFor="col-url">{t('v3.websiteIntel.originalUrl')}</label>
                    <input id="col-url" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} placeholder="https://example.invalid" required />
                  </div>
                  <div className="field">
                    <label htmlFor="col-cid">{t('v3.collection.caseIdOptional')}</label>
                    <input id="col-cid" value={siteCaseId} onChange={(e) => setSiteCaseId(e.target.value)} />
                  </div>
                  <Button type="submit" tone="primary" disabled={siteBusy}>
                    <Globe size={16} aria-hidden="true" />
                    {siteBusy ? t('phase57.loading') : t('v3.collection.collectWebsiteAction')}
                  </Button>
                </form>
                {siteErr && <Alert tone="error">{t(siteErr)}</Alert>}
                {siteResult && (
                  <div className="stack">
                    {siteResult.status === 'disabled' ? (
                      <Alert tone="warning">{t('v3.collection.externalDisabledState')}</Alert>
                    ) : (
                      <dl className="conn-kv">
                        <div><dt>{t('apiInvestigations.colStatus')}</dt><dd>{siteResult.status}</dd></div>
                        <div><dt>{t('v3.websiteIntel.finalUrl')}</dt><dd className="conn-mono">{siteResult.final_url ? defangApiIndicator(siteResult.final_url) : '—'}</dd></div>
                        <div><dt>{t('v3.collection.httpStatus')}</dt><dd>{siteResult.http_status ?? '—'}</dd></div>
                        <div><dt>{t('v3.collection.pageTitle')}</dt><dd>{siteResult.title ?? '—'}</dd></div>
                        {siteResult.failure_reason && <div><dt>{t('phase57.reason')}</dt><dd>{siteResult.failure_reason}</dd></div>}
                        {siteResult.screenshot_sha256 && <div><dt>SHA-256</dt><dd className="conn-mono">{siteResult.screenshot_sha256}</dd></div>}
                      </dl>
                    )}
                    {siteResult.screenshot_base64 && (
                      <img
                        src={`data:image/png;base64,${siteResult.screenshot_base64}`}
                        alt={t('v3.collection.screenshotAlt')}
                        style={{ maxWidth: '100%', border: 'var(--edge)', borderRadius: 'var(--radius)' }}
                      />
                    )}
                  </div>
                )}
              </Card>

              <Card className="shell-panel stack">
                <h2>{t('v3.collection.domainHeading')}</h2>
                <form className="stack" onSubmit={(e) => void runDomainCollect(e)}>
                  <div className="field">
                    <label htmlFor="col-host">{t('apiSpecialists.colHost')}</label>
                    <input id="col-host" value={domHost} onChange={(e) => setDomHost(e.target.value)} placeholder="example.invalid" required />
                  </div>
                  <Button type="submit" tone="primary" disabled={domBusy}>
                    {domBusy ? t('phase57.loading') : t('v3.collection.collectDomainAction')}
                  </Button>
                </form>
                {domErr && <Alert tone="error">{t(domErr)}</Alert>}
                {domResult && (
                  domResult.status === 'disabled' ? (
                    <Alert tone="warning">{t('v3.collection.externalDisabledState')}</Alert>
                  ) : (
                    <dl className="conn-kv">
                      <div><dt>{t('apiInvestigations.colStatus')}</dt><dd>{domResult.status ?? '—'}</dd></div>
                      <div><dt>{t('v3.intel.colSource')}</dt><dd>{domResult.source ?? '—'}</dd></div>
                      <div><dt>{t('phase57.reason')}</dt><dd>{domResult.failure_reason ?? '—'}</dd></div>
                    </dl>
                  )
                )}
              </Card>
            </div>
          )}

          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>{t('v3.collection.jobsHeading')}</h2>
              <Button tone="outline" disabled={jobsQuery.loading} onClick={jobsQuery.reload}>
                <RefreshCw size={16} aria-hidden="true" />
                {t('complaints.refresh')}
              </Button>
            </div>
            {jobErr && <Alert tone="error">{t(jobErr)}</Alert>}
            {jobsQuery.loading && <LoadingSpinner />}
            {jobsQuery.errorKey && <Alert tone="error">{t(jobsQuery.errorKey)}</Alert>}
            {jobsQuery.data && jobsQuery.data.items.length === 0 && (
              <Alert tone="info">{t('v3.collection.emptyJobs')}</Alert>
            )}
            {jobsQuery.data && jobsQuery.data.items.length > 0 && (
              <div className="table-wrap" role="region" aria-label={t('v3.collection.jobsHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiData.complaints.colId')}</th>
                      <th scope="col">{t('v3.collection.colTarget')}</th>
                      <th scope="col">{t('apiInvestigations.colStatus')}</th>
                      <th scope="col">{t('phase57.reason')}</th>
                      <th scope="col">{t('apiData.complaints.colCreated')}</th>
                      {canCollect && <th scope="col">{t('apiData.complaints.colAction')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {jobsQuery.data.items.map((job) => (
                      <tr key={job.id}>
                        <td className="conn-mono">{job.id.slice(0, 12)}…</td>
                        <td className="conn-mono">{defangApiIndicator(job.target)}</td>
                        <td>{job.status}</td>
                        <td>{job.error ?? '—'}</td>
                        <td>{formatIstDateTime(job.created_at, i18n.language)}</td>
                        {canCollect && (
                          <td>
                            {(job.status === 'queued' || job.status === 'running') ? (
                              <Button tone="outline" onClick={() => void handleCancelJob(job.id)}>
                                <XCircle size={14} aria-hidden="true" />
                                {t('cancel')}
                              </Button>
                            ) : '—'}
                          </td>
                        )}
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
