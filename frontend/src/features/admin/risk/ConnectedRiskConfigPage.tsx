import { useState, type FormEvent } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiProcessing } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const ADMIN_TABS = [
  { to: '/admin/officers', labelKey: 'shell.officers', exact: true },
  { to: '/admin/audit', labelKey: 'shell.audit' },
  { to: '/admin/system', labelKey: 'shell.systemStatus' },
  { to: '/admin/risk-config', labelKey: 'dashSimple.actions.riskConfig' },
]

export function ConnectedRiskConfigPage() {
  const { t, i18n } = useTranslation()

  const [scope, setScope] = useState<'payment' | 'website'>('payment')
  const [versionTag, setVersionTag] = useState('')
  const [weightsText, setWeightsText] = useState('anonymous_transfer=20\nupi_personal_account=10\ncrypto_only_payment=25')
  const [t1, setT1] = useState(25)
  const [t2, setT2] = useState(50)
  const [t3, setT3] = useState(75)
  const [activate, setActivate] = useState(true)
  const [notes, setNotes] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const [taxCode, setTaxCode] = useState('')
  const [taxLabel, setTaxLabel] = useState('')
  const [taxType, setTaxType] = useState('')
  const [taxMsg, setTaxMsg] = useState<string | null>(null)
  const [taxErr, setTaxErr] = useState<string | null>(null)

  const configsQuery = useApiQuery('scoring-configs', (signal) => apiProcessing.listScoringConfigs(undefined, signal))
  const taxonomyQuery = useApiQuery('admin-taxonomy', (signal) => apiProcessing.listTaxonomy(signal))

  function parseWeights(): Record<string, number> | null {
    const out: Record<string, number> = {}
    for (const line of weightsText.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const idx = trimmed.indexOf('=')
      if (idx <= 0) return null
      const k = trimmed.slice(0, idx).trim()
      const v = Number(trimmed.slice(idx + 1).trim())
      if (!k || !Number.isInteger(v) || v < 0 || v > 100) return null
      out[k] = v
    }
    return Object.keys(out).length ? out : null
  }

  function handleValidateConfig(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    setMsg(null)
    if (versionTag.trim().length < 3) {
      setErr('v3.riskConfig.invalidVersion')
      return
    }
    if (!(0 < t1 && t1 < t2 && t2 < t3 && t3 <= 100)) {
      setErr('v3.riskConfig.invalidThresholds')
      return
    }
    if (!parseWeights()) {
      setErr('v3.riskConfig.invalidWeights')
      return
    }
    setConfirmOpen(true)
  }

  async function handleSaveConfig() {
    const weights = parseWeights()
    if (!weights || busy) return
    setBusy(true)
    setErr(null)
    try {
      await apiProcessing.createScoringConfig({
        version_tag: versionTag.trim(),
        scope,
        weights,
        thresholds: [t1, t2, t3],
        activate,
        notes: notes.trim() || null,
      })
      setConfirmOpen(false)
      setMsg(t('v3.riskConfig.createdSummary', { tag: versionTag.trim() }))
      setVersionTag('')
      setNotes('')
      configsQuery.reload()
    } catch (cause) {
      setConfirmOpen(false)
      setErr(apiErrorTranslationKey(cause))
    } finally {
      setBusy(false)
    }
  }

  async function handleAddTaxonomy(e: FormEvent) {
    e.preventDefault()
    if (!taxCode.trim() || !taxLabel.trim()) return
    setTaxMsg(null)
    setTaxErr(null)
    try {
      const res = await apiProcessing.addTaxonomyCategory({
        code: taxCode.trim(),
        label: taxLabel.trim(),
        website_type: taxType.trim() || null,
      })
      setTaxMsg(t('v3.riskConfig.taxonomyAdded', { code: res.registered, count: res.count }))
      setTaxCode('')
      setTaxLabel('')
      setTaxType('')
      taxonomyQuery.reload()
    } catch (cause) {
      setTaxErr(apiErrorTranslationKey(cause))
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('v3.riskConfig.title')}
        description={t('v3.riskConfig.description')}
      >
        <Button tone="outline" onClick={() => { configsQuery.reload(); taxonomyQuery.reload() }}>
          <RefreshCw size={16} aria-hidden="true" />
          {t('complaints.refresh')}
        </Button>
      </PageHeader>

      <Alert tone="warning">{t('v3.riskConfig.versioningNotice')}</Alert>
      <SectionTabs items={ADMIN_TABS} />

      <Card className="shell-panel stack">
        <h2>{t('v3.riskConfig.createHeading')}</h2>
        <form className="stack" onSubmit={handleValidateConfig}>
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
            <div className="field">
              <label htmlFor="sc-scope">{t('v3.riskConfig.scopeLabel')}</label>
              <select id="sc-scope" value={scope} onChange={(e) => setScope(e.target.value === 'website' ? 'website' : 'payment')}>
                <option value="payment">Payment</option>
                <option value="website">Website</option>
              </select>
            </div>
            <div className="field" style={{ flex: '1 1 14rem' }}>
              <label htmlFor="sc-ver">{t('v3.riskConfig.versionTagLabel')}</label>
              <input id="sc-ver" value={versionTag} onChange={(e) => setVersionTag(e.target.value)} placeholder="payment-v2" required />
            </div>
            <div className="field" style={{ maxWidth: '7rem' }}>
              <label htmlFor="sc-t1">Medium</label>
              <input id="sc-t1" type="number" min={1} max={97} value={t1} onChange={(e) => setT1(Number(e.target.value))} />
            </div>
            <div className="field" style={{ maxWidth: '7rem' }}>
              <label htmlFor="sc-t2">High</label>
              <input id="sc-t2" type="number" min={2} max={98} value={t2} onChange={(e) => setT2(Number(e.target.value))} />
            </div>
            <div className="field" style={{ maxWidth: '7rem' }}>
              <label htmlFor="sc-t3">Critical</label>
              <input id="sc-t3" type="number" min={3} max={100} value={t3} onChange={(e) => setT3(Number(e.target.value))} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="sc-weights">{t('v3.riskConfig.weightsLabel')}</label>
            <textarea id="sc-weights" rows={4} value={weightsText} onChange={(e) => setWeightsText(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sc-notes">{t('v3.intel.colNotes')}</label>
            <input id="sc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
          </div>
          <label className="row" style={{ gap: '0.4rem', alignItems: 'center' }}>
            <input type="checkbox" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
            <span>{t('v3.riskConfig.activateLabel')}</span>
          </label>
          {confirmOpen ? (
            <Alert tone="warning">
              <div className="stack">
                <span>{t('v3.riskConfig.confirmCreate', { tag: versionTag.trim(), scope })}</span>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <Button type="button" tone="primary" disabled={busy} onClick={() => void handleSaveConfig()}>
                    {t('v3.riskConfig.confirmAction')}
                  </Button>
                  <Button type="button" tone="outline" onClick={() => setConfirmOpen(false)}>{t('cancel')}</Button>
                </div>
              </div>
            </Alert>
          ) : (
            <div>
              <Button type="submit" tone="primary">
                <Plus size={16} aria-hidden="true" />
                {t('v3.riskConfig.saveVersionAction')}
              </Button>
            </div>
          )}
        </form>
        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="error">{t(err)}</Alert>}
      </Card>

      <Card className="shell-panel stack">
        <h2>{t('v3.riskConfig.historyHeading')}</h2>
        {configsQuery.loading && <LoadingSpinner />}
        {configsQuery.errorKey && <Alert tone="error">{t(configsQuery.errorKey)}</Alert>}
        {configsQuery.data && configsQuery.data.length === 0 && (
          <Alert tone="info">{t('v3.riskConfig.emptyConfigs')}</Alert>
        )}
        {configsQuery.data && configsQuery.data.length > 0 && (
          <div className="table-wrap" role="region" aria-label={t('v3.riskConfig.historyHeading')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('v3.riskConfig.versionTagLabel')}</th>
                  <th scope="col">{t('v3.riskConfig.scopeLabel')}</th>
                  <th scope="col">{t('v3.riskConfig.thresholdsCol')}</th>
                  <th scope="col">{t('apiInvestigations.colStatus')}</th>
                  <th scope="col">{t('apiData.complaints.colCreated')}</th>
                </tr>
              </thead>
              <tbody>
                {configsQuery.data.map((cfg) => (
                  <tr key={cfg.id}>
                    <td className="conn-mono">{cfg.version_tag}</td>
                    <td>{cfg.scope}</td>
                    <td className="conn-mono">{cfg.thresholds.join(' / ')}</td>
                    <td>{cfg.active ? t('admin.officers.active') : t('v3.riskConfig.historical')}</td>
                    <td>{formatIstDateTime(cfg.created_at, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="shell-panel stack">
        <h2>{t('v3.riskConfig.taxonomyHeading')}</h2>
        <form className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={(e) => void handleAddTaxonomy(e)}>
          <div className="field">
            <label htmlFor="tx-code">{t('v3.riskConfig.codeLabel')}</label>
            <input id="tx-code" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} placeholder="qr_refund_scam" required />
          </div>
          <div className="field" style={{ flex: '1 1 14rem' }}>
            <label htmlFor="tx-label">{t('v3.riskConfig.categoryLabel')}</label>
            <input id="tx-label" value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} placeholder="QR Refund Scam" required />
          </div>
          <div className="field">
            <label htmlFor="tx-type">{t('v3.websiteIntel.colWebsiteType')}</label>
            <input id="tx-type" value={taxType} onChange={(e) => setTaxType(e.target.value)} placeholder="payment_fraud" />
          </div>
          <Button type="submit" tone="outline">{t('v3.riskConfig.addCategoryAction')}</Button>
        </form>
        {taxMsg && <Alert tone="success">{taxMsg}</Alert>}
        {taxErr && <Alert tone="error">{t(taxErr)}</Alert>}
        {taxonomyQuery.data && (
          <div className="table-wrap" role="region" aria-label={t('v3.riskConfig.taxonomyHeading')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('v3.riskConfig.codeLabel')}</th>
                  <th scope="col">{t('v3.riskConfig.categoryLabel')}</th>
                  <th scope="col">{t('v3.websiteIntel.colWebsiteType')}</th>
                </tr>
              </thead>
              <tbody>
                {taxonomyQuery.data.map((cat) => (
                  <tr key={cat.code}>
                    <td className="conn-mono">{cat.code}</td>
                    <td>{cat.label}</td>
                    <td>{cat.website_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
