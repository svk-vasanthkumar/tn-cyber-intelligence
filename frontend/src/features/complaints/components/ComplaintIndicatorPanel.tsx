import { useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type {
  ExtractionResult,
  IndicatorOccurrenceWithMeta,
} from '../../../types/domain/models'
import { ServiceError } from '../../../services/contracts/service'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import { Button } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState } from '../../../components/ui/Display'
import { formatNumber, indicatorTypeLabel } from '../../dashboard/utils/format'

export function ComplaintIndicatorPanel({
  indicators,
  complaintStatus,
  canExtract,
  onExtract,
}: {
  indicators: IndicatorOccurrenceWithMeta[]
  complaintStatus: 'pending' | 'extracted'
  canExtract: boolean
  onExtract: () => Promise<ExtractionResult>
}) {
  const { t, i18n } = useTranslation()
  const [running, setRunning] = useState(false)
  const [lastResult, setLastResult] = useState<ExtractionResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const contextByIndicatorId = new Map(
    (lastResult?.indicators ?? []).map((item) => [
      item.indicatorId,
      item.context,
    ]),
  )

  async function runExtraction() {
    if (running || !canExtract) return
    setRunning(true)
    setError(null)
    try {
      const result = await onExtract()
      setLastResult(result)
    } catch (err) {
      if (err instanceof ServiceError) {
        setError(t(err.translationKey))
      } else {
        setError(t('mock.errors.internal'))
      }
    } finally {
      setRunning(false)
    }
  }

  return (
    <Card className="cmp-panel">
      <div className="cmp-panel-head">
        <h2>{t('complaints.extraction.title')}</h2>
        {canExtract ? (
          <Button
            tone={complaintStatus === 'extracted' ? 'outline' : 'primary'}
            onClick={runExtraction}
            loading={running}
          >
            <Fingerprint aria-hidden="true" />
            {running
              ? t('complaints.extracting')
              : complaintStatus === 'extracted'
                ? t('complaints.reExtract')
                : t('complaints.extract')}
          </Button>
        ) : (
          <small>{t('complaints.extraction.readOnlyNote')}</small>
        )}
      </div>

      <Alert tone="warning">{t('complaints.extraction.disclaimer')}</Alert>

      {error && <Alert tone="error">{error}</Alert>}

      {lastResult && (
        <Alert tone={lastResult.totalDetected === 0 ? 'info' : 'success'}>
          {lastResult.totalDetected === 0
            ? t('complaints.extraction.zeroDetected')
            : t('complaints.extraction.resultSummary', {
                detected: lastResult.totalDetected,
                saved: lastResult.newlySaved,
                existing: lastResult.duplicates,
              })}
        </Alert>
      )}

      {indicators.length === 0 ? (
        <div className="cmp-empty-inline">
          <EmptyState
            title={
              complaintStatus === 'extracted'
                ? t('complaints.extraction.zeroDetected')
                : t('complaints.extraction.emptyPrompt')
            }
          />
        </div>
      ) : (
        <>
          <small>{t('complaints.extraction.defangNote')}</small>
          <div className="table-wrap" tabIndex={0}>
            <table className="cmp-table">
              <thead>
                <tr>
                  <th scope="col">{t('complaints.extraction.colType')}</th>
                  <th scope="col">{t('complaints.extraction.colRaw')}</th>
                  <th scope="col">{t('complaints.extraction.colNormalized')}</th>
                  {lastResult && (
                    <th scope="col">{t('complaints.extraction.colContext')}</th>
                  )}
                  <th scope="col" className="cmp-num">
                    {t('complaints.extraction.colOccurrences')}
                  </th>
                  <th scope="col" className="cmp-num">
                    {t('complaints.extraction.colComplaints')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {indicators.map((entry) => (
                  <tr key={entry.occurrence.id}>
                    <td>
                      <Link
                        to={`/intelligence/indicators/${encodeURIComponent(entry.indicator.id)}`}
                      >
                        {indicatorTypeLabel(entry.indicator.type, t)}
                      </Link>
                    </td>
                    <td>
                      <span className="cmp-defanged">
                        {defangIndicator(entry.occurrence.value)}
                      </span>
                    </td>
                    <td>
                      <span className="cmp-defanged">
                        {defangIndicator(entry.indicator.normalized)}
                      </span>
                    </td>
                    {lastResult && (
                      <td className="cmp-wrap">
                        {contextByIndicatorId.get(entry.indicator.id) ?? '—'}
                      </td>
                    )}
                    <td className="cmp-num">
                      {formatNumber(entry.totalOccurrences, i18n.language)}
                    </td>
                    <td className="cmp-num">
                      {formatNumber(entry.complaintCount, i18n.language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}
