import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { services } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import type {
  InvestigationOverviewItem,
  ReportType,
} from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { Button, Select } from '../../components/ui/Controls'
import { Alert, Card } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import '../../styles/reports.css'

export function ReportGeneratePage() {
  const { t, i18n } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const presetInv = searchParams.get('investigationId') ?? ''

  const [investigations, setInvestigations] = useState<
    InvestigationOverviewItem[]
  >([])
  const [invId, setInvId] = useState(presetInv)
  const [reportType, setReportType] = useState<ReportType>('preliminary')
  const [language, setLanguage] = useState<'en' | 'ta'>(
    i18n.language.startsWith('ta') ? 'ta' : 'en',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void services.investigations.overview().then((rows) => {
      if (cancelled) return
      const eligible = rows.filter(
        (r) =>
          r.investigation.status === 'completed' ||
          r.investigation.status === 'partial',
      )
      setInvestigations(eligible)
      setInvId((curr) => curr || eligible[0]?.investigation.id || '')
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleGenerate() {
    if (!officer || !invId || busy) return
    setBusy(true)
    setError(null)
    try {
      const created = await services.reports.generate(
        invId,
        { reportType, language },
        { officerId: officer.id },
      )
      navigate(`/reports/${encodeURIComponent(created.id)}`)
    } catch (err) {
      setError(
        err instanceof ServiceError ? t(err.translationKey) : t('failed'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rep-root">
      <div className="rep-header">
        <PageHeader
          title={t('reportFlow.generateTitle')}
          description={t('reportFlow.form.note')}
        />
        <Link className="btn outline" to="/reports">
          <ArrowLeft aria-hidden="true" />
          {t('reportFlow.backToRepository')}
        </Link>
      </div>

      <Alert tone="info">{t('reportFlow.prototypeBanner')}</Alert>
      {error && <Alert tone="error">{error}</Alert>}

      <Card className="rep-panel">
        <div className="stack">
          <Select
            label={t('reportFlow.form.investigation')}
            value={invId}
            onChange={(e) => setInvId(e.target.value)}
          >
            {investigations.map((item) => (
              <option
                key={item.investigation.id}
                value={item.investigation.id}
              >
                {item.investigation.id} · {item.sourceReference} (
                {item.investigation.status})
              </option>
            ))}
          </Select>

          <Select
            label={t('reportFlow.form.reportType')}
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
          >
            <option value="preliminary">
              {t('reportFlow.types.preliminary')}
            </option>
            <option value="officer-reviewed">
              {t('reportFlow.types.officer-reviewed')}
            </option>
            <option value="rejected-summary">
              {t('reportFlow.types.rejected-summary')}
            </option>
          </Select>

          <Select
            label={t('reportFlow.form.language')}
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'ta')}
          >
            <option value="en">{t('english')}</option>
            <option value="ta">{t('tamil')}</option>
          </Select>

          <div className="row">
            <Button
              tone="primary"
              disabled={!invId || busy}
              onClick={() => void handleGenerate()}
            >
              {busy
                ? t('reportFlow.actions.generating')
                : t('reportFlow.actions.generate')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
