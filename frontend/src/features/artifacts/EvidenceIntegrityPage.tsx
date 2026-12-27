import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../services'
import type { EvidenceOverviewItem } from '../../types/domain/models'
import { useAuth } from '../../store/auth'
import { usePermission } from '../../hooks/usePermission'
import { Button } from '../../components/ui/Controls'
import { Alert, Card, EmptyState } from '../../components/ui/Display'
import { PageHeader } from '../../components/ui/Navigation'
import { statusLabel, statusTone } from '../dashboard/utils/format'
import { TamperDemonstration } from './components/TamperDemonstration'
import '../../styles/artifacts.css'

export function EvidenceIntegrityPage() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const isAdmin = usePermission('administer')
  const revision = useSyncExternalStore(subscribe, getRevision)
  const [items, setItems] = useState<EvidenceOverviewItem[]>([])
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void services.evidence.overview().then((rows) => {
      if (!cancelled) setItems(rows)
    })
    return () => {
      cancelled = true
    }
  }, [revision])

  const modified = items.filter((i) => i.record.integrity === 'modified')
  const unchecked = items.filter((i) => i.record.integrity === 'unchecked')

  async function handleBatchVerify() {
    if (!officer || busy || unchecked.length === 0) return
    setBusy(true)
    setSummary(null)
    try {
      const targetIds = unchecked.slice(0, 20).map((i) => i.record.id)
      const results = await services.evidence.batchVerify(targetIds, {
        officerId: officer.id,
      })
      const ok = results.filter((r) => r.intact).length
      const bad = results.length - ok
      setSummary(`Verified ${results.length} artifact(s): ${ok} matched, ${bad} mismatch/missing.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="evd-root">
      <div className="evd-header">
        <PageHeader
          title={t('evidenceRepo.integrityTitle')}
          description={t('evidenceRepo.repositorySubtitle')}
        />
        <div className="evd-header-actions">
          <Link className="btn outline" to="/evidence">
            <ArrowLeft aria-hidden="true" />
            {t('evidenceRepo.backToRepository')}
          </Link>
          <Button
            tone="primary"
            disabled={busy || unchecked.length === 0}
            onClick={() => void handleBatchVerify()}
          >
            <ShieldCheck aria-hidden="true" />
            {t('evidenceRepo.actions.batchVerify')}
          </Button>
        </div>
      </div>

      {summary && <Alert tone="info">{summary}</Alert>}

      <Card className="evd-panel">
        <h2>
          {t('evidenceRepo.stats.modified')} ({modified.length})
        </h2>
        {modified.length === 0 ? (
          <EmptyState title="No modified evidence detected." />
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('evidenceRepo.stats.modified')}
            tabIndex={0}
          >
            <table className="evd-table">
              <thead>
                <tr>
                  <th scope="col">Evidence ID</th>
                  <th scope="col">Investigation</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {modified.map((item) => (
                  <tr key={item.record.id}>
                    <td className="evd-mono">
                      <Link to={`/evidence/${encodeURIComponent(item.record.id)}`}>
                        {item.record.id}
                      </Link>
                    </td>
                    <td className="evd-mono">{item.record.investigationId}</td>
                    <td>
                      <span
                        className="evd-badge"
                        style={{
                          ['--tone' as string]: statusTone(item.record.integrity),
                        }}
                      >
                        {statusLabel(item.record.integrity, t)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isAdmin && <TamperDemonstration />}
    </div>
  )
}
