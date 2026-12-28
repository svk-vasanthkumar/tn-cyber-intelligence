import { Link, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiEvidence, apiInvestigations } from '../../../services'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { formatIstDateTime } from '../../dashboard/utils/format'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export function ConnectedEvidenceListPage() {
  const { t, i18n } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramCaseId = searchParams.get('caseId') ?? ''

  const { data: invPage, loading: invLoading } = useApiQuery(
    'evidence-list-cases',
    (signal) => apiInvestigations.list({ skip: 0, limit: 50, order: 'desc', signal }),
  )

  const selectedCaseId = paramCaseId || (invPage?.items[0]?.id ?? '')

  const { data: items, loading, errorKey } = useApiQuery(
    `evidence-manifest:${selectedCaseId}`,
    (signal) => apiEvidence.list(selectedCaseId, signal),
    Boolean(selectedCaseId),
  )

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.evidence')}
        description={t('apiEvidence.listDescription')}
      >
        {selectedCaseId && (
          <Link
            className="btn outline"
            to={`/evidence/integrity?caseId=${encodeURIComponent(selectedCaseId)}`}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {t('apiEvidence.openIntegrity')}
          </Link>
        )}
      </PageHeader>

      <Alert tone="info">{t('apiEvidence.storageNotice')}</Alert>
      {invLoading && <LoadingSpinner />}

      <Card className="shell-panel stack">
        <div className="field">
          <label htmlFor="api-ev-case">{t('apiInvestigations.selectInvestigation')}</label>
          <select
            id="api-ev-case"
            value={selectedCaseId}
            onChange={(e) => {
              if (e.target.value) setSearchParams({ caseId: e.target.value })
            }}
          >
            {(!invPage || invPage.items.length === 0) && (
              <option value="">{t('apiInvestigations.emptyState')}</option>
            )}
            {invPage?.items.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.id.slice(0, 12)}… — #{inv.complaintId} ({inv.status})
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
          <div className="table-wrap" role="region" aria-label={t('shell.evidence')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiEvidence.colId')}</th>
                  <th scope="col">{t('apiEvidence.colKind')}</th>
                  <th scope="col">{t('apiEvidence.colSource')}</th>
                  <th scope="col">{t('apiEvidence.colSize')}</th>
                  <th scope="col">{t('apiEvidence.colDigest')}</th>
                  <th scope="col">{t('apiData.complaints.colCreated')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id}>
                    <td className="conn-mono">
                      <Link to={`/evidence/${ev.id}?caseId=${encodeURIComponent(ev.caseId)}`}>
                        {ev.id.slice(0, 12)}…
                      </Link>
                    </td>
                    <td>{ev.kind}</td>
                    <td className="conn-mono">{ev.source}</td>
                    <td>{ev.size} B</td>
                    <td className="conn-mono">{ev.digest.slice(0, 16)}…</td>
                    <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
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
