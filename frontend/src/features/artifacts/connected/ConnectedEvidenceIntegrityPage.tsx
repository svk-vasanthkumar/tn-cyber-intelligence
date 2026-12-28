import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiEvidence, apiInvestigations } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedEvidenceIntegrityPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramCaseId = searchParams.get('caseId') ?? ''

  const { data: invPage } = useApiQuery(
    'ev-integrity-cases',
    (signal) => apiInvestigations.list({ skip: 0, limit: 50, order: 'desc', signal }),
  )
  const selectedCaseId = paramCaseId || (invPage?.items[0]?.id ?? '')

  const { data: items, loading, errorKey } = useApiQuery(
    `ev-integrity-list:${selectedCaseId}`,
    (signal) => apiEvidence.list(selectedCaseId, signal),
    Boolean(selectedCaseId),
  )

  const [results, setResults] = useState<Record<string, 'intact' | 'mismatch' | 'error'>>({})
  const [running, setRunning] = useState(false)

  const handleVerifyAll = useCallback(async () => {
    if (!items || running) return
    setRunning(true)
    const next: Record<string, 'intact' | 'mismatch' | 'error'> = {}
    for (const item of items) {
      try {
        const res = await apiEvidence.verify(item.id)
        next[item.id] = res.intact ? 'intact' : 'mismatch'
      } catch {
        next[item.id] = 'error'
      }
      setResults({ ...next })
    }
    setRunning(false)
  }, [items, running])

  return (
    <div className="stack">
      <PageHeader
        title={t('apiEvidence.integrityTitle')}
        description={t('apiEvidence.integrityDescription')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link className="btn outline" to="/evidence">
            {t('apiEvidence.backToList')}
          </Link>
          <Button
            tone="primary"
            disabled={running || !items || items.length === 0}
            onClick={() => void handleVerifyAll()}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {running ? t('apiEvidence.verifying') : t('apiEvidence.verifySequential')}
          </Button>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiEvidence.tamperDemoMockOnlyNotice')}</Alert>

      <Card className="shell-panel stack">
        <div className="field">
          <label htmlFor="api-ev-int-case">{t('apiInvestigations.selectInvestigation')}</label>
          <select
            id="api-ev-int-case"
            value={selectedCaseId}
            onChange={(e) => {
              setResults({})
              if (e.target.value) setSearchParams({ caseId: e.target.value })
            }}
          >
            {(!invPage || invPage.items.length === 0) && (
              <option value="">{t('apiInvestigations.emptyState')}</option>
            )}
            {invPage?.items.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.id.slice(0, 12)}… — #{inv.complaintId}
              </option>
            ))}
          </select>
        </div>

        {loading && <LoadingSpinner />}
        {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}
        {!loading && !errorKey && items && items.length === 0 && (
          <Alert tone="info">{t('apiEvidence.emptyState')}</Alert>
        )}

        {!loading && !errorKey && items && items.length > 0 && (
          <div className="table-wrap" role="region" aria-label={t('apiEvidence.integrityTitle')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiEvidence.colId')}</th>
                  <th scope="col">{t('apiEvidence.colKind')}</th>
                  <th scope="col">{t('apiEvidence.colDigest')}</th>
                  <th scope="col">{t('apiEvidence.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const st = results[item.id]
                  return (
                    <tr key={item.id}>
                      <td className="conn-mono">
                        <Link to={`/evidence/${item.id}?caseId=${encodeURIComponent(item.caseId)}`}>
                          {item.id.slice(0, 12)}…
                        </Link>
                      </td>
                      <td>{item.kind}</td>
                      <td className="conn-mono">{item.digest.slice(0, 16)}…</td>
                      <td>
                        <span
                          className="conn-badge"
                          style={{
                            ['--tone' as string]:
                              st === 'intact'
                                ? 'var(--success)'
                                : st === 'mismatch' || st === 'error'
                                  ? 'var(--error)'
                                  : 'var(--muted)',
                          }}
                        >
                          {st ? t(`apiEvidence.statuses.${st}`) : t('apiEvidence.statuses.not_verified')}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
