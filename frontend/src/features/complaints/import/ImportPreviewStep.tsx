import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BulkImportMode } from '../../../types/domain/models'
import { Button, SearchInput } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState } from '../../../components/ui/Display'
import { Pagination } from '../../../components/ui/Navigation'
import { formatNumber } from '../../dashboard/utils/format'
import type { ValidatedImportRow } from '../utils/validation'

type PreviewFilter = 'all' | 'valid' | 'invalid' | 'duplicate'
const PREVIEW_PAGE_SIZE = 10

export function ImportPreviewStep({
  rows,
  blankRowsIgnored,
  mode,
  confirmStage,
  executing,
  executeError,
  onModeChange,
  onBack,
  onProceedToConfirm,
  onExecute,
}: {
  rows: ValidatedImportRow[]
  blankRowsIgnored: number
  mode: BulkImportMode
  confirmStage: boolean
  executing: boolean
  executeError: string | null
  onModeChange: (mode: BulkImportMode) => void
  onBack: () => void
  onProceedToConfirm: () => void
  onExecute: () => void
}) {
  const { t, i18n } = useTranslation()
  const [statusFilter, setStatusFilter] = useState<PreviewFilter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const counts = useMemo(() => {
    const valid = rows.filter((row) => row.status === 'valid').length
    const invalid = rows.filter((row) => row.status === 'invalid').length
    const duplicate = rows.filter((row) => row.status === 'duplicate').length
    return {
      total: rows.length,
      valid,
      invalid,
      duplicate,
      skipped: invalid + duplicate,
    }
  }, [rows])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false
      if (needle) {
        const text = [
          row.reference,
          row.district,
          row.categoryRaw,
          ...row.errors,
        ]
          .join(' ')
          .toLowerCase()
        if (!text.includes(needle)) return false
      }
      return true
    })
  }, [rows, statusFilter, search])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PREVIEW_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice(
    (safePage - 1) * PREVIEW_PAGE_SIZE,
    safePage * PREVIEW_PAGE_SIZE,
  )

  const strictBlocked = mode === 'strict' && counts.skipped > 0
  const canExecute =
    !executing && (mode === 'strict' ? counts.skipped === 0 && counts.valid > 0 : counts.valid > 0)

  const statusTone = (status: ValidatedImportRow['status']) =>
    status === 'valid'
      ? 'var(--success)'
      : status === 'duplicate'
        ? 'var(--warning)'
        : 'var(--error)'

  return (
    <Card className="cmp-panel">
      <div className="cmp-panel-head">
        <h2>
          {confirmStage
            ? t('complaints.import.steps.execute')
            : t('complaints.import.steps.validation')}
        </h2>
      </div>

      <Alert tone="info">{t('complaints.import.previewNotice')}</Alert>
      {executeError && <Alert tone="error">{executeError}</Alert>}

      <div className="cmp-import-stats">
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.total')}</dt>
          <dd>{formatNumber(counts.total, i18n.language)}</dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.valid')}</dt>
          <dd style={{ color: 'var(--success)' }}>
            {formatNumber(counts.valid, i18n.language)}
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.invalid')}</dt>
          <dd style={{ color: 'var(--error)' }}>
            {formatNumber(counts.invalid, i18n.language)}
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.duplicate')}</dt>
          <dd style={{ color: 'var(--warning)' }}>
            {formatNumber(counts.duplicate, i18n.language)}
          </dd>
        </div>
        <div className="cmp-meta-item">
          <dt>{t('complaints.import.counts.blank')}</dt>
          <dd>{formatNumber(blankRowsIgnored, i18n.language)}</dd>
        </div>
      </div>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>{t('complaints.import.modeTitle')}</legend>
        <div className="cmp-radio-stack">
          <label className="cmp-radio-card">
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'valid_only'}
              onChange={() => onModeChange('valid_only')}
              disabled={executing}
            />
            <span>
              <strong>{t('complaints.import.modeValidOnly')}</strong>
              <small>{t('complaints.import.modeValidOnlyDesc')}</small>
            </span>
          </label>
          <label className="cmp-radio-card">
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'strict'}
              onChange={() => onModeChange('strict')}
              disabled={executing}
            />
            <span>
              <strong>{t('complaints.import.modeStrict')}</strong>
              <small>{t('complaints.import.modeStrictDesc')}</small>
            </span>
          </label>
        </div>
      </fieldset>

      {confirmStage && (
        <Alert tone={strictBlocked || counts.valid === 0 ? 'warning' : 'success'}>
          {strictBlocked
            ? t('complaints.import.strictBlockedSummary', {
                skipped: counts.skipped,
              })
            : t('complaints.import.confirmSummary', {
                valid: counts.valid,
                skipped: counts.skipped,
              })}
        </Alert>
      )}

      {!confirmStage && (
        <>
          <div className="cmp-filters-top">
            <div className="cmp-filter-pills" role="group" aria-label={t('complaints.import.colStatus')}>
              {(
                [
                  ['all', 'filterAll', counts.total],
                  ['valid', 'filterValid', counts.valid],
                  ['invalid', 'filterInvalid', counts.invalid],
                  ['duplicate', 'filterDuplicate', counts.duplicate],
                ] as const
              ).map(([key, labelKey, count]) => (
                <button
                  key={key}
                  type="button"
                  className="cmp-pill"
                  aria-pressed={statusFilter === key}
                  onClick={() => {
                    setStatusFilter(key)
                    setPage(1)
                  }}
                >
                  {t('complaints.import.' + labelKey)} ({count})
                </button>
              ))}
            </div>
            <SearchInput
              label={t('complaints.filters.search')}
              value={search}
              onValue={(value) => {
                setSearch(value)
                setPage(1)
              }}
            />
          </div>

          {pageRows.length === 0 ? (
            <EmptyState title={t('noResults')} />
          ) : (
            <div className="table-wrap" tabIndex={0}>
              <table className="cmp-table">
                <thead>
                  <tr>
                    <th scope="col">{t('complaints.import.colRow')}</th>
                    <th scope="col">{t('complaints.columns.reference')}</th>
                    <th scope="col">{t('complaints.columns.district')}</th>
                    <th scope="col">{t('complaints.columns.category')}</th>
                    <th scope="col">{t('complaints.import.colStatus')}</th>
                    <th scope="col">{t('complaints.import.colMessage')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="cmp-num">{row.rowNumber}</td>
                      <td className="cmp-mono">{row.reference || '—'}</td>
                      <td>{row.district || '—'}</td>
                      <td>{row.categoryRaw || '—'}</td>
                      <td>
                        <span
                          className="cmp-badge"
                          style={{ ['--tone' as string]: statusTone(row.status) }}
                        >
                          {t(
                            'complaints.import.status' +
                              row.status[0].toUpperCase() +
                              row.status.slice(1),
                          )}
                        </span>
                      </td>
                      <td className="cmp-wrap">
                        {row.errors.length > 0 ? row.errors.join(' · ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <Pagination page={safePage} pages={totalPages} onPage={setPage} />
          )}
        </>
      )}

      <div className="cmp-step-actions">
        <Button tone="outline" onClick={onBack} disabled={executing}>
          {t('complaints.import.back')}
        </Button>
        {confirmStage ? (
          <Button
            tone="primary"
            disabled={!canExecute}
            loading={executing}
            onClick={onExecute}
          >
            {executing
              ? t('complaints.import.executing')
              : t('complaints.import.executeImport')}
          </Button>
        ) : (
          <Button tone="primary" onClick={onProceedToConfirm}>
            {t('complaints.import.nextToConfirm')}
          </Button>
        )}
      </div>
    </Card>
  )
}
