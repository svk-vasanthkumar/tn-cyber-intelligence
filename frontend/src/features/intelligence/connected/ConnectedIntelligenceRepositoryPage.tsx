import { useState, type FormEvent } from 'react'
import { RefreshCw, Search, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiIntelligence } from '../../../services'
import {
  BLACKLIST_RELIABILITIES,
  BLACKLIST_STATUSES,
  INDICATOR_INTEL_STATUSES,
  type BlacklistLookupResult,
  type BlacklistReliability,
  type BlacklistStatus,
  type IndicatorIntelStatus,
  type LookalikeResponse,
} from '../../../services/http/dto/intelligence'
import { BACKEND_INDICATOR_TYPES } from '../../../services/http/dto/indicators'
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

const INTEL_TABS = [
  { to: '/intelligence/correlation', labelKey: 'dashSimple.actions.relatedComplaints' },
  { to: '/intelligence/indicators', labelKey: 'dashSimple.actions.indicators' },
  { to: '/intelligence/graph', labelKey: 'shell.graph' },
  { to: '/intelligence/repository', labelKey: 'v3.nav.intelligenceRepository' },
]

type Tab = 'blacklist' | 'statuses' | 'lookalikes' | 'infrastructure' | 'import'

function statusTone(status: string): string {
  switch (status) {
    case 'Confirmed Blacklisted':
    case 'Blacklisted':
      return 'var(--error)'
    case 'Reported':
    case 'Suspected':
    case 'Previously Reported':
    case 'Under Monitoring':
      return 'var(--warning)'
    case 'Whitelisted':
    case 'Benign':
    case 'Not Found':
      return 'var(--success)'
    default:
      return 'var(--muted)'
  }
}

const PAGE_SIZE = 25

export function ConnectedIntelligenceRepositoryPage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((s) => s.officer)
  const role = officer?.role ?? 'analyst'
  const canImport = role === 'administrator' || role === 'investigator'
  const canUpdateStatus = role === 'administrator' || role === 'investigator' || role === 'reviewer'

  const [tab, setTab] = useState<Tab>('blacklist')

  // Blacklist filters & lookup
  const [blType, setBlType] = useState('')
  const [blStatus, setBlStatus] = useState('')
  const [blSource, setBlSource] = useState('')
  const [blSkip, setBlSkip] = useState(0)
  const [lookupType, setLookupType] = useState('domain')
  const [lookupValue, setLookupValue] = useState('')
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupResult, setLookupResult] = useState<BlacklistLookupResult | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)

  // Indicator statuses
  const [stType, setStType] = useState('')
  const [stStatus, setStStatus] = useState('')
  const [stSkip, setStSkip] = useState(0)
  const [editType, setEditType] = useState('domain')
  const [editValue, setEditValue] = useState('')
  const [editStatus, setEditStatus] = useState<IndicatorIntelStatus>('Under Monitoring')
  const [editNotes, setEditNotes] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [editMsg, setEditMsg] = useState<string | null>(null)
  const [editErr, setEditErr] = useState<string | null>(null)

  // Look-alikes
  const [laCandidates, setLaCandidates] = useState('')
  const [laRefs, setLaRefs] = useState('')
  const [laDist, setLaDist] = useState(2)
  const [laBusy, setLaBusy] = useState(false)
  const [laResult, setLaResult] = useState<LookalikeResponse | null>(null)
  const [laErr, setLaErr] = useState<string | null>(null)

  // Infrastructure relations
  const [infType, setInfType] = useState('')
  const [infPivot, setInfPivot] = useState('')
  const [infSkip, setInfSkip] = useState(0)

  // Import form (single authorised entry or JSON lines)
  const [impType, setImpType] = useState('domain')
  const [impValue, setImpValue] = useState('')
  const [impSource, setImpSource] = useState('')
  const [impRel, setImpRel] = useState<BlacklistReliability>('medium')
  const [impStatus, setImpStatus] = useState<BlacklistStatus>('Reported')
  const [impCategory, setImpCategory] = useState('')
  const [impReason, setImpReason] = useState('')
  const [impBusy, setImpBusy] = useState(false)
  const [impResult, setImpResult] = useState<string | null>(null)
  const [impErr, setImpErr] = useState<string | null>(null)

  const blacklistQuery = useApiQuery(
    `intel-bl:${blType}:${blStatus}:${blSource}:${blSkip}`,
    (signal) =>
      apiIntelligence.listBlacklist(
        { indicatorType: blType, status: blStatus, source: blSource, skip: blSkip, limit: PAGE_SIZE },
        signal,
      ),
    tab === 'blacklist',
  )

  const statusQuery = useApiQuery(
    `intel-st:${stType}:${stStatus}:${stSkip}`,
    (signal) =>
      apiIntelligence.listIndicatorStatuses(
        { indicatorType: stType, status: stStatus, skip: stSkip, limit: PAGE_SIZE },
        signal,
      ),
    tab === 'statuses',
  )

  const infraQuery = useApiQuery(
    `intel-inf:${infType}:${infPivot}:${infSkip}`,
    (signal) =>
      apiIntelligence.listInfrastructureRelations(
        { relationType: infType, pivotValue: infPivot, skip: infSkip, limit: PAGE_SIZE },
        signal,
      ),
    tab === 'infrastructure',
  )

  async function runLookup(event: FormEvent) {
    event.preventDefault()
    if (!lookupValue.trim() || lookupBusy) return
    setLookupBusy(true)
    setLookupError(null)
    try {
      setLookupResult(await apiIntelligence.lookupBlacklist(lookupType, lookupValue.trim()))
    } catch (err) {
      setLookupError(apiErrorTranslationKey(err))
    } finally {
      setLookupBusy(false)
    }
  }

  async function runStatusUpdate(event: FormEvent) {
    event.preventDefault()
    if (!editValue.trim() || editBusy) return
    setEditBusy(true)
    setEditMsg(null)
    setEditErr(null)
    try {
      const updated = await apiIntelligence.updateIndicatorStatus({
        indicator_type: editType,
        value: editValue.trim(),
        status: editStatus,
        notes: editNotes.trim() || null,
      })
      setEditMsg(`${defangApiIndicator(updated.normalized_value)} → ${updated.status}`)
      setEditValue('')
      setEditNotes('')
      statusQuery.reload()
    } catch (err) {
      setEditErr(apiErrorTranslationKey(err))
    } finally {
      setEditBusy(false)
    }
  }

  async function runLookalikes(event: FormEvent) {
    event.preventDefault()
    const candidates = laCandidates.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
    const references = laRefs.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
    if (candidates.length === 0 || laBusy) return
    setLaBusy(true)
    setLaErr(null)
    try {
      setLaResult(
        await apiIntelligence.findLookalikes({
          candidates,
          references: references.length ? references : undefined,
          max_edit_distance: laDist,
        }),
      )
    } catch (err) {
      setLaErr(apiErrorTranslationKey(err))
    } finally {
      setLaBusy(false)
    }
  }

  async function runImport(event: FormEvent) {
    event.preventDefault()
    if (!impValue.trim() || !impSource.trim() || impBusy) return
    setImpBusy(true)
    setImpResult(null)
    setImpErr(null)
    try {
      const res = await apiIntelligence.importBlacklist([
        {
          indicator_type: impType,
          value: impValue.trim(),
          source: impSource.trim(),
          reliability: impRel,
          status: impStatus,
          category: impCategory.trim() || null,
          reason: impReason.trim() || null,
        },
      ])
      setImpResult(
        t('v3.intel.importSummary', {
          imported: res.imported,
          updated: res.updated,
          invalid: res.invalid,
        }),
      )
      setImpValue('')
      setImpReason('')
      blacklistQuery.reload()
    } catch (err) {
      setImpErr(apiErrorTranslationKey(err))
    } finally {
      setImpBusy(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.intel.title')}
        description={t('v3.intel.description')}
      />

      <Alert tone="info">{t('v3.intel.cautionNotice')}</Alert>
      <SectionTabs items={INTEL_TABS} />

      <div className="row" role="tablist" aria-label={t('v3.intel.title')} style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
        {([
          ['blacklist', t('v3.intel.tabs.blacklist')],
          ['statuses', t('v3.intel.tabs.statuses')],
          ['lookalikes', t('v3.intel.tabs.lookalikes')],
          ['infrastructure', t('v3.intel.tabs.infrastructure')],
          ...(canImport ? [['import', t('v3.intel.tabs.import')]] : []),
        ] as Array<[Tab, string]>).map(([id, label]) => (
          <Button
            key={id}
            role="tab"
            aria-selected={tab === id}
            tone={tab === id ? 'primary' : 'outline'}
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {tab === 'blacklist' && (
        <>
          <Card className="shell-panel stack">
            <h2>{t('v3.intel.lookupHeading')}</h2>
            <form className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={(e) => void runLookup(e)}>
              <div className="field">
                <label htmlFor="bl-lookup-type">{t('apiData.indicators.colType')}</label>
                <select id="bl-lookup-type" value={lookupType} onChange={(e) => setLookupType(e.target.value)}>
                  {BACKEND_INDICATOR_TYPES.map((k) => (
                    <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ flex: '1 1 16rem' }}>
                <label htmlFor="bl-lookup-val">{t('v3.intel.indicatorValue')}</label>
                <input id="bl-lookup-val" value={lookupValue} onChange={(e) => setLookupValue(e.target.value)} placeholder="example.invalid" required />
              </div>
              <Button type="submit" tone="primary" disabled={lookupBusy}>
                <Search size={16} aria-hidden="true" />
                {lookupBusy ? t('phase57.loading') : t('v3.intel.lookupAction')}
              </Button>
            </form>
            {lookupError && <Alert tone="error">{t(lookupError)}</Alert>}
            {lookupResult && (
              <div className="stack">
                <dl className="conn-kv">
                  <div>
                    <dt>{t('v3.intel.colStatus')}</dt>
                    <dd>
                      <span className="conn-badge" style={{ ['--tone' as string]: statusTone(lookupResult.status) }}>
                        {lookupResult.status}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>{t('v3.intel.localChecked')}</dt>
                    <dd>{lookupResult.local_source_checked ? t('yes') : t('no')}</dd>
                  </div>
                  <div>
                    <dt>{t('v3.intel.externalStatus')}</dt>
                    <dd>{lookupResult.external_source_status}</dd>
                  </div>
                  <div>
                    <dt>{t('v3.intel.matchesLabel')}</dt>
                    <dd>{lookupResult.matches.length}</dd>
                  </div>
                </dl>
                {lookupResult.note && <Alert tone="info">{lookupResult.note}</Alert>}
              </div>
            )}
          </Card>

          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>{t('v3.intel.blacklistHeading')}</h2>
              <Button tone="outline" disabled={blacklistQuery.loading} onClick={blacklistQuery.reload}>
                <RefreshCw size={16} aria-hidden="true" />
                {t('complaints.refresh')}
              </Button>
            </div>
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div className="field">
                <label htmlFor="bl-f-type">{t('apiData.indicators.colType')}</label>
                <select id="bl-f-type" value={blType} onChange={(e) => { setBlType(e.target.value); setBlSkip(0) }}>
                  <option value="">{t('apiData.indicators.allTypes')}</option>
                  {BACKEND_INDICATOR_TYPES.map((k) => (
                    <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="bl-f-status">{t('v3.intel.colStatus')}</label>
                <select id="bl-f-status" value={blStatus} onChange={(e) => { setBlStatus(e.target.value); setBlSkip(0) }}>
                  <option value="">{t('apiInvestigations.allStatuses')}</option>
                  {BLACKLIST_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="bl-f-source">{t('v3.intel.colSource')}</label>
                <input id="bl-f-source" value={blSource} onChange={(e) => { setBlSource(e.target.value); setBlSkip(0) }} />
              </div>
            </div>
            {blacklistQuery.loading && <LoadingSpinner />}
            {blacklistQuery.errorKey && <Alert tone="error">{t(blacklistQuery.errorKey)}</Alert>}
            {blacklistQuery.data && blacklistQuery.data.items.length === 0 && (
              <Alert tone="info">{t('v3.intel.emptyBlacklist')}</Alert>
            )}
            {blacklistQuery.data && blacklistQuery.data.items.length > 0 && (
              <>
                <div className="table-wrap" role="region" aria-label={t('v3.intel.blacklistHeading')} tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t('apiData.indicators.colType')}</th>
                        <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                        <th scope="col">{t('v3.intel.colStatus')}</th>
                        <th scope="col">{t('v3.intel.colSource')}</th>
                        <th scope="col">{t('v3.intel.colReliability')}</th>
                        <th scope="col">{t('v3.intel.colReason')}</th>
                        <th scope="col">{t('apiData.complaints.colCreated')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blacklistQuery.data.items.map((row) => (
                        <tr key={row.id}>
                          <td>{row.indicator_type.replace(/_/g, ' ')}</td>
                          <td className="conn-mono">{defangApiIndicator(row.normalized_value)}</td>
                          <td>
                            <span className="conn-badge" style={{ ['--tone' as string]: statusTone(row.status) }}>
                              {row.status}
                            </span>
                          </td>
                          <td>{row.source}</td>
                          <td>{row.reliability}</td>
                          <td style={{ overflowWrap: 'anywhere' }}>{row.reason ?? '—'}</td>
                          <td>{formatIstDateTime(row.created_at, i18n.language)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <small>{t('apiReviews.pageRange', { from: blSkip + 1, to: Math.min(blSkip + PAGE_SIZE, blacklistQuery.data.total), total: blacklistQuery.data.total })}</small>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <Button tone="outline" disabled={blSkip === 0} onClick={() => setBlSkip(Math.max(0, blSkip - PAGE_SIZE))}>{t('apiReviews.previousPage')}</Button>
                    <Button tone="outline" disabled={blSkip + PAGE_SIZE >= blacklistQuery.data.total} onClick={() => setBlSkip(blSkip + PAGE_SIZE)}>{t('apiReviews.nextPage')}</Button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </>
      )}

      {tab === 'statuses' && (
        <>
          {canUpdateStatus && (
            <Card className="shell-panel stack">
              <h2>{t('v3.intel.updateStatusHeading')}</h2>
              <form className="stack" onSubmit={(e) => void runStatusUpdate(e)}>
                <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div className="field">
                    <label htmlFor="st-edit-type">{t('apiData.indicators.colType')}</label>
                    <select id="st-edit-type" value={editType} onChange={(e) => setEditType(e.target.value)}>
                      {BACKEND_INDICATOR_TYPES.map((k) => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}
                    </select>
                  </div>
                  <div className="field" style={{ flex: '1 1 14rem' }}>
                    <label htmlFor="st-edit-val">{t('v3.intel.indicatorValue')}</label>
                    <input id="st-edit-val" value={editValue} onChange={(e) => setEditValue(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="st-edit-status">{t('v3.intel.colStatus')}</label>
                    <select id="st-edit-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value as IndicatorIntelStatus)}>
                      {INDICATOR_INTEL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="st-edit-notes">{t('v3.intel.colNotes')}</label>
                  <input id="st-edit-notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} maxLength={2000} />
                </div>
                <div>
                  <Button type="submit" tone="primary" disabled={editBusy}>
                    {editBusy ? t('phase57.loading') : t('v3.intel.updateStatusAction')}
                  </Button>
                </div>
              </form>
              {editMsg && <Alert tone="success">{editMsg}</Alert>}
              {editErr && <Alert tone="error">{t(editErr)}</Alert>}
            </Card>
          )}
          <Card className="shell-panel stack">
            <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>{t('v3.intel.statusesHeading')}</h2>
              <Button tone="outline" disabled={statusQuery.loading} onClick={statusQuery.reload}>
                <RefreshCw size={16} aria-hidden="true" />
                {t('complaints.refresh')}
              </Button>
            </div>
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div className="field">
                <label htmlFor="st-f-type">{t('apiData.indicators.colType')}</label>
                <select id="st-f-type" value={stType} onChange={(e) => { setStType(e.target.value); setStSkip(0) }}>
                  <option value="">{t('apiData.indicators.allTypes')}</option>
                  {BACKEND_INDICATOR_TYPES.map((k) => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="st-f-status">{t('v3.intel.colStatus')}</label>
                <select id="st-f-status" value={stStatus} onChange={(e) => { setStStatus(e.target.value); setStSkip(0) }}>
                  <option value="">{t('apiInvestigations.allStatuses')}</option>
                  {INDICATOR_INTEL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            {statusQuery.loading && <LoadingSpinner />}
            {statusQuery.errorKey && <Alert tone="error">{t(statusQuery.errorKey)}</Alert>}
            {statusQuery.data && statusQuery.data.items.length === 0 && (
              <Alert tone="info">{t('v3.intel.emptyStatuses')}</Alert>
            )}
            {statusQuery.data && statusQuery.data.items.length > 0 && (
              <div className="table-wrap" role="region" aria-label={t('v3.intel.statusesHeading')} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t('apiData.indicators.colType')}</th>
                      <th scope="col">{t('apiData.indicators.colDefanged')}</th>
                      <th scope="col">{t('v3.intel.colStatus')}</th>
                      <th scope="col">{t('v3.intel.colSource')}</th>
                      <th scope="col">{t('v3.intel.colNotes')}</th>
                      <th scope="col">{t('apiInvestigations.colUpdated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statusQuery.data.items.map((row) => (
                      <tr key={row.id}>
                        <td>{row.indicator_type.replace(/_/g, ' ')}</td>
                        <td className="conn-mono">{defangApiIndicator(row.normalized_value)}</td>
                        <td>
                          <span className="conn-badge" style={{ ['--tone' as string]: statusTone(row.status) }}>
                            {row.status}
                          </span>
                        </td>
                        <td>{row.source}</td>
                        <td style={{ overflowWrap: 'anywhere' }}>{row.notes ?? '—'}</td>
                        <td>{formatIstDateTime(row.updated_at, i18n.language)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'lookalikes' && (
        <Card className="shell-panel stack">
          <h2>{t('v3.intel.lookalikesHeading')}</h2>
          <Alert tone="info">{t('v3.intel.lookalikeDisclaimer')}</Alert>
          <form className="stack" onSubmit={(e) => void runLookalikes(e)}>
            <div className="field">
              <label htmlFor="la-cand">{t('v3.intel.candidatesLabel')}</label>
              <textarea id="la-cand" rows={3} value={laCandidates} onChange={(e) => setLaCandidates(e.target.value)} placeholder="examp1e.com, sbi-kyc-update.invalid" required />
            </div>
            <div className="field">
              <label htmlFor="la-refs">{t('v3.intel.referencesLabel')}</label>
              <textarea id="la-refs" rows={2} value={laRefs} onChange={(e) => setLaRefs(e.target.value)} placeholder="Optional — leave blank to compare against stored domains" />
            </div>
            <div className="field" style={{ maxWidth: '12rem' }}>
              <label htmlFor="la-dist">{t('v3.intel.maxDistanceLabel')}</label>
              <select id="la-dist" value={laDist} onChange={(e) => setLaDist(Number(e.target.value))}>
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </div>
            <div>
              <Button type="submit" tone="primary" disabled={laBusy}>
                {laBusy ? t('phase57.loading') : t('v3.intel.checkLookalikes')}
              </Button>
            </div>
          </form>
          {laErr && <Alert tone="error">{t(laErr)}</Alert>}
          {laResult && (
            <div className="stack">
              <p>{t('v3.intel.lookalikeSummary', { leads: laResult.total_leads, refs: laResult.reference_count })}</p>
              {laResult.items.length > 0 && (
                <div className="table-wrap" role="region" aria-label={t('v3.intel.lookalikesHeading')} tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t('v3.intel.colCandidate')}</th>
                        <th scope="col">{t('v3.intel.colReference')}</th>
                        <th scope="col">{t('v3.intel.colDistance')}</th>
                        <th scope="col">{t('v3.intel.colMatchType')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {laResult.items.map((lead, idx) => (
                        <tr key={idx}>
                          <td className="conn-mono">{defangApiIndicator(lead.candidate)}</td>
                          <td className="conn-mono">{defangApiIndicator(lead.reference)}</td>
                          <td>{lead.edit_distance}</td>
                          <td>{Array.isArray(lead.match_types) ? lead.match_types.join(', ') : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === 'infrastructure' && (
        <Card className="shell-panel stack">
          <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2>{t('v3.intel.infraHeading')}</h2>
            <Button tone="outline" disabled={infraQuery.loading} onClick={infraQuery.reload}>
              <RefreshCw size={16} aria-hidden="true" />
              {t('complaints.refresh')}
            </Button>
          </div>
          <Alert tone="info">{t('v3.intel.infraDisclaimer')}</Alert>
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
            <div className="field">
              <label htmlFor="inf-type">{t('v3.intel.colRelationType')}</label>
              <select id="inf-type" value={infType} onChange={(e) => { setInfType(e.target.value); setInfSkip(0) }}>
                <option value="">{t('apiData.indicators.allTypes')}</option>
                {['shared_ip', 'shared_ns', 'shared_cert', 'historical_domain_ip', 'registration_link', 'redirect_domain', 'shared_payment'].map((rt) => (
                  <option key={rt} value={rt}>{rt.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="inf-pivot">{t('v3.intel.colPivot')}</label>
              <input id="inf-pivot" value={infPivot} onChange={(e) => { setInfPivot(e.target.value); setInfSkip(0) }} />
            </div>
          </div>
          {infraQuery.loading && <LoadingSpinner />}
          {infraQuery.errorKey && <Alert tone="error">{t(infraQuery.errorKey)}</Alert>}
          {infraQuery.data && infraQuery.data.items.length === 0 && (
            <Alert tone="info">{t('v3.intel.emptyInfra')}</Alert>
          )}
          {infraQuery.data && infraQuery.data.items.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('v3.intel.infraHeading')} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('v3.intel.colRelationType')}</th>
                    <th scope="col">{t('v3.intel.colPivot')}</th>
                    <th scope="col">{t('apiData.graph.colSource')}</th>
                    <th scope="col">{t('apiData.graph.colTarget')}</th>
                    <th scope="col">{t('v3.intel.colSource')}</th>
                  </tr>
                </thead>
                <tbody>
                  {infraQuery.data.items.map((rel) => (
                    <tr key={rel.id}>
                      <td>{rel.relation_type.replace(/_/g, ' ')}</td>
                      <td className="conn-mono">{defangApiIndicator(rel.pivot_value)}</td>
                      <td className="conn-mono">{defangApiIndicator(rel.source_entity)}</td>
                      <td className="conn-mono">{defangApiIndicator(rel.target_entity)}</td>
                      <td>{rel.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'import' && canImport && (
        <Card className="shell-panel stack">
          <h2>{t('v3.intel.importHeading')}</h2>
          <form className="stack" onSubmit={(e) => void runImport(e)}>
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div className="field">
                <label htmlFor="imp-type">{t('apiData.indicators.colType')}</label>
                <select id="imp-type" value={impType} onChange={(e) => setImpType(e.target.value)}>
                  {BACKEND_INDICATOR_TYPES.map((k) => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div className="field" style={{ flex: '1 1 16rem' }}>
                <label htmlFor="imp-val">{t('v3.intel.indicatorValue')}</label>
                <input id="imp-val" value={impValue} onChange={(e) => setImpValue(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="imp-src">{t('v3.intel.colSource')}</label>
                <input id="imp-src" value={impSource} onChange={(e) => setImpSource(e.target.value)} required />
              </div>
            </div>
            <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
              <div className="field">
                <label htmlFor="imp-rel">{t('v3.intel.colReliability')}</label>
                <select id="imp-rel" value={impRel} onChange={(e) => setImpRel(e.target.value as BlacklistReliability)}>
                  {BLACKLIST_RELIABILITIES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="imp-stat">{t('v3.intel.colStatus')}</label>
                <select id="imp-stat" value={impStatus} onChange={(e) => setImpStatus(e.target.value as BlacklistStatus)}>
                  {BLACKLIST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="imp-cat">{t('apiData.complaints.colCategory')}</label>
                <input id="imp-cat" value={impCategory} onChange={(e) => setImpCategory(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="imp-reason">{t('v3.intel.colReason')}</label>
              <input id="imp-reason" value={impReason} onChange={(e) => setImpReason(e.target.value)} maxLength={2000} />
            </div>
            <div>
              <Button type="submit" tone="primary" disabled={impBusy}>
                <Upload size={16} aria-hidden="true" />
                {impBusy ? t('phase57.loading') : t('v3.intel.importSubmit')}
              </Button>
            </div>
          </form>
          {impResult && <Alert tone="success">{impResult}</Alert>}
          {impErr && <Alert tone="error">{t(impErr)}</Alert>}
        </Card>
      )}
    </div>
  )
}
