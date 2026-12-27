import { useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AuditEvent } from '../../../../types/domain/models'
import { services } from '../../../../services'
import { ServiceError } from '../../../../services/contracts/service'
import { useAuth } from '../../../../store/auth'
import {
  buildAuditCsv,
  buildAuditJson,
  downloadTextFile,
  MAX_AUDIT_EXPORT_ROWS,
} from '../../../../services/mock/audit/serialization'
import { Alert } from '../../../../components/ui/Display'
import { Button } from '../../../../components/ui/Controls'
import '../../../../styles/audit.css'

export function AuditExportActions({
  events,
  actorNames,
  scopeSummary,
}: {
  events: readonly AuditEvent[]
  actorNames: ReadonlyMap<string, string>
  scopeSummary: string
}) {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  )

  async function handleExport(format: 'csv' | 'json') {
    if (!officer) return
    if (events.length > MAX_AUDIT_EXPORT_ROWS) {
      setNotice({
        text: t('admin.audit.exportLimitError', { max: MAX_AUDIT_EXPORT_ROWS }),
        error: true,
      })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const content =
        format === 'csv'
          ? buildAuditCsv(events, actorNames)
          : buildAuditJson(events, actorNames, scopeSummary)
      await services.audit.logExport(format, events.length, scopeSummary, {
        officerId: officer.id,
      })
      const stamp = new Date().toISOString().slice(0, 10)
      downloadTextFile(
        content,
        format === 'csv'
          ? 'text/csv;charset=utf-8'
          : 'application/json;charset=utf-8',
        `tn-cyber-audit-${stamp}.${format}`,
      )
      setNotice({
        text: t('admin.audit.exportSuccess', {
          count: events.length,
          format: format.toUpperCase(),
        }),
        error: false,
      })
    } catch (cause) {
      setNotice({
        text: t(
          cause instanceof ServiceError
            ? cause.translationKey
            : 'mock.errors.internal',
        ),
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="aud-export-bar">
        <div>
          <strong>{t('admin.audit.exportScopeTitle')}</strong>
          <div>
            <small>
              {t('admin.audit.exportScopeMeta', {
                count: events.length,
                max: MAX_AUDIT_EXPORT_ROWS,
              })}
            </small>
          </div>
        </div>
        <div className="adm-actions">
          <Button
            tone="outline"
            disabled={busy || events.length === 0}
            onClick={() => void handleExport('csv')}
          >
            <Download size={16} aria-hidden="true" />
            {t('admin.audit.exportCsv')}
          </Button>
          <Button
            tone="outline"
            disabled={busy || events.length === 0}
            onClick={() => void handleExport('json')}
          >
            <Download size={16} aria-hidden="true" />
            {t('admin.audit.exportJson')}
          </Button>
        </div>
      </div>
      {notice && (
        <Alert tone={notice.error ? 'error' : 'success'}>{notice.text}</Alert>
      )}
    </div>
  )
}
