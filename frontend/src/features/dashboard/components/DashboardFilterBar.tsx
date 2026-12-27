import { useState } from 'react'
import { Filter, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  ComplaintCategory,
  DashboardDatePreset,
  DashboardFilter,
  InvestigationStatus,
} from '../../../types/domain/models'
import { categories } from '../../../types/domain/models'
import { Button, Input, Select } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'
import {
  categoryLabel,
  countActiveFilters,
  statusLabel,
  validateCustomDateRange,
} from '../utils/format'

const datePresets: DashboardDatePreset[] = [
  'all',
  'today',
  '7d',
  '30d',
  '90d',
  'custom',
]

const investigationStatuses: InvestigationStatus[] = [
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
]

export function DashboardFilterBar({
  filter,
  districts,
  onChange,
  onClear,
  showDistrict = true,
  showCategory = true,
  showStatus = true,
}: {
  filter: DashboardFilter
  districts: string[]
  onChange: (next: DashboardFilter) => void
  onClear: () => void
  showDistrict?: boolean
  showCategory?: boolean
  showStatus?: boolean
}) {
  const { t } = useTranslation()
  const syncedKey = `${filter.datePreset ?? 'all'}|${filter.fromDate ?? ''}|${filter.toDate ?? ''}`
  const [prevKey, setPrevKey] = useState(syncedKey)
  const [draftFrom, setDraftFrom] = useState(filter.fromDate ?? '')
  const [draftTo, setDraftTo] = useState(filter.toDate ?? '')
  const [rangeError, setRangeError] = useState<string | null>(null)

  if (prevKey !== syncedKey) {
    setPrevKey(syncedKey)
    setDraftFrom(filter.fromDate ?? '')
    setDraftTo(filter.toDate ?? '')
    if (filter.datePreset !== 'custom') setRangeError(null)
  }

  const activeCount = countActiveFilters(filter)

  function handlePreset(preset: DashboardDatePreset) {
    setRangeError(null)
    if (preset === 'custom') {
      onChange({
        ...filter,
        datePreset: 'custom',
        fromDate: draftFrom,
        toDate: draftTo,
      })
      return
    }
    onChange({
      ...filter,
      datePreset: preset,
      fromDate: '',
      toDate: '',
    })
  }

  function applyCustomRange() {
    const issue = validateCustomDateRange(draftFrom, draftTo)
    if (issue) {
      setRangeError(t('dashboard.filters.' + issue))
      return
    }
    setRangeError(null)
    onChange({
      ...filter,
      datePreset: 'custom',
      fromDate: draftFrom.trim(),
      toDate: draftTo.trim(),
    })
  }

  function handleClear() {
    setDraftFrom('')
    setDraftTo('')
    setRangeError(null)
    onClear()
  }

  return (
    <section aria-labelledby="dash-filters-title">
      <Card className="dash-filter-card">
        <div className="dash-panel-head">
          <h2 id="dash-filters-title" className="row" style={{ fontSize: 'var(--body)' }}>
            <Filter aria-hidden="true" />
            {t('dashboard.filters.title')}
          </h2>
          {activeCount > 0 && (
            <span className="dash-chip">
              {t('dashboard.filters.activeCount', { count: activeCount })}
            </span>
          )}
        </div>

        <div className="dash-filter-row">
          <Select
            label={t('dashboard.filters.dateRange')}
            value={filter.datePreset ?? 'all'}
            onChange={(e) =>
              handlePreset(e.target.value as DashboardDatePreset)
            }
          >
            {datePresets.map((preset) => (
              <option key={preset} value={preset}>
                {t('dashboard.filters.' + preset)}
              </option>
            ))}
          </Select>

          {filter.datePreset === 'custom' && (
            <>
              <Input
                type="date"
                label={t('dashboard.filters.fromDate')}
                value={draftFrom}
                onChange={(e) => {
                  setDraftFrom(e.target.value)
                  setRangeError(null)
                }}
              />
              <Input
                type="date"
                label={t('dashboard.filters.toDate')}
                value={draftTo}
                onChange={(e) => {
                  setDraftTo(e.target.value)
                  setRangeError(null)
                }}
              />
            </>
          )}

          {showDistrict && (
            <Select
              label={t('dashboard.filters.district')}
              value={filter.district ?? ''}
              onChange={(e) =>
                onChange({ ...filter, district: e.target.value })
              }
            >
              <option value="">{t('dashboard.filters.allDistricts')}</option>
              {districts.map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </Select>
          )}

          {showCategory && (
            <Select
              label={t('dashboard.filters.category')}
              value={filter.category ?? ''}
              onChange={(e) =>
                onChange({
                  ...filter,
                  category: e.target.value as
                    | ComplaintCategory
                    | 'unclassified'
                    | '',
                })
              }
            >
              <option value="">{t('dashboard.filters.allCategories')}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {categoryLabel(cat, t)}
                </option>
              ))}
              <option value="unclassified">
                {categoryLabel('unclassified', t)}
              </option>
            </Select>
          )}

          {showStatus && (
            <Select
              label={t('dashboard.filters.status')}
              value={filter.investigationStatus ?? ''}
              onChange={(e) =>
                onChange({
                  ...filter,
                  investigationStatus: e.target.value as
                    | InvestigationStatus
                    | '',
                })
              }
            >
              <option value="">{t('dashboard.filters.allStatuses')}</option>
              {investigationStatuses.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status, t)}
                </option>
              ))}
            </Select>
          )}
        </div>

        {rangeError && <Alert tone="error">{rangeError}</Alert>}

        <div className="dash-filter-actions">
          <small className="dash-filter-note">
            {t('dashboard.dateBoundaryNote')}
          </small>
          <div className="dash-filter-buttons">
            {filter.datePreset === 'custom' && (
              <Button tone="primary" onClick={applyCustomRange}>
                {t('dashboard.filters.apply')}
              </Button>
            )}
            <Button
              tone="outline"
              onClick={handleClear}
              disabled={activeCount === 0 && !draftFrom && !draftTo && !rangeError}
            >
              <X aria-hidden="true" />
              {t('dashboard.filters.clear')}
            </Button>
          </div>
        </div>
      </Card>
    </section>
  )
}
