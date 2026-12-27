import { Download, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { BulkImportResult } from '../../../types/domain/models'
import { Button } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'
import { formatIstDateTime, formatNumber } from '../../dashboard/utils/format'
import { downloadErrorReport } from '../utils/export'

export function ImportResultsStep({
  result,
  onRestart,
}: {
  result: BulkImportResult
  onRestart: () => void
}) {
  const { t, i18n } = useTranslation()
  const hasErrors = result.rows.some((row) => row.outcome !== 'imported')

  const bannerTone =
    result.outcome === 'completed'
      ? 'success'
      : result.outcome === 'partial'
        ? 'warning'
        : 'error'

  const bannerKey =
    result.outcome === 'completed'
      ? 'complaints.import.outcomeCompleted'
      : result.outcome === 'partial'
        ? 'complaints.import.outcomePartial'
        : result.outcome === 'rejected'
          ? 'complaints.import.outcomeRejected'
          : 'complaints.import.outcomeFailed'

  return (
    <Card className="cmp-panel">
      <div className="cmp-panel-head">
        <h2>{t('complaints.import.resultsTitle')}</h2>
        <small>
          {t('complaints.import.completedAt', {
            time: formatIstDateTime(result.completedAt, i18n.language),
          })}
        </small>
      </div>

      <Alert tone={bannerTone}>{t(bannerKey)}</Alert>

      <div className="cmp-import-stats">
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.total')}</dt>
          <dd>{formatNumber(result.totalProcessed, i18n.language)}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.statusImported')}</dt>
          <dd style={{ color: 'var(--success)' }}>
            {formatNumber(result.importedCount, i18n.language)}
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.duplicate')}</dt>
          <dd style={{ color: 'var(--warning)' }}>
            {formatNumber(result.duplicateCount, i18n.language)}
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.invalid')}</dt>
          <dd style={{ color: 'var(--error)' }}>
            {formatNumber(result.invalidCount, i18n.language)}
          </dd>
        </div>
      </div>

      <small>{t('complaints.import.historyLimitNote')}</small>

      <div className="row">
        {hasErrors && (
          <Button
            tone="outline"
            onClick={() => downloadErrorReport(result.rows)}
          >
            <Download aria-hidden="true" />
            {t('complaints.import.downloadErrorReport')}
          </Button>
        )}
        <Button tone="outline" onClick={onRestart}>
          <RotateCcw aria-hidden="true" />
          {t('complaints.import.startAnother')}
        </Button>
        <Link className="btn primary" to="/complaints">
          {t('complaints.import.viewImported')}
        </Link>
      </div>
    </Card>
  )
}
