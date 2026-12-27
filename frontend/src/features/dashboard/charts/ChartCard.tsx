import { useId, useState, type ReactNode } from 'react'
import { BarChart3, Table as TableIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card, EmptyState } from '../../../components/ui/Display'
import { Button } from '../../../components/ui/Controls'

export interface ChartDatum {
  key: string
  label: string
  value: number
  color?: string
}

export function ChartCard({
  title,
  subtitle,
  data,
  tableHeaders,
  footer,
  isEmpty,
  selectedKey,
  onClearSelection,
  onSelect,
  showPercent = false,
  renderChart,
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  tableHeaders: [string, string]
  footer?: string
  isEmpty?: boolean
  selectedKey?: string | null
  onClearSelection?: () => void
  onSelect?: (key: string) => void
  showPercent?: boolean
  renderChart: () => ReactNode
}) {
  const { t, i18n } = useTranslation()
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const headingId = useId()
  const total = data.reduce((sum, item) => sum + item.value, 0)
  const empty = isEmpty ?? data.length === 0
  const numberFmt = new Intl.NumberFormat(
    i18n.language.startsWith('ta') ? 'ta-IN' : 'en-IN',
  )
  const pctFmt = new Intl.NumberFormat(
    i18n.language.startsWith('ta') ? 'ta-IN' : 'en-IN',
    { style: 'percent', maximumFractionDigits: 1 },
  )

  return (
    <section aria-labelledby={headingId} style={{ minWidth: 0 }}>
      <Card className="dash-chart-card">
        <div className="dash-chart-head">
          <div className="dash-chart-titles">
            <h3 id={headingId}>{title}</h3>
            {subtitle && <span className="dash-chart-subtitle">{subtitle}</span>}
          </div>
          <div className="dash-chart-controls">
            {selectedKey && onClearSelection && (
              <Button tone="ghost" onClick={onClearSelection}>
                {t('dashboard.clearSelection')}
              </Button>
            )}
            {!empty && (
              <div
                className="dash-view-toggle"
                role="group"
                aria-label={title}
              >
                <button
                  type="button"
                  aria-pressed={view === 'chart'}
                  onClick={() => setView('chart')}
                >
                  <BarChart3 aria-hidden="true" />
                  {t('dashboard.viewChart')}
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'table'}
                  onClick={() => setView('table')}
                >
                  <TableIcon aria-hidden="true" />
                  {t('dashboard.viewTable')}
                </button>
              </div>
            )}
          </div>
        </div>

        {empty ? (
          <div className="dash-empty-inline">
            <EmptyState title={t('dashboard.noChartData')} />
          </div>
        ) : view === 'chart' ? (
          <div className="dash-chart-body" role="img" aria-label={title}>
            {renderChart()}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th scope="col">{tableHeaders[0]}</th>
                  <th scope="col" className="dash-num">
                    {tableHeaders[1]}
                  </th>
                  {showPercent && (
                    <th scope="col" className="dash-num">
                      {t('dashboard.tables.share')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.key}>
                    <td>
                      {onSelect ? (
                        <button
                          type="button"
                          className="btn ghost"
                          style={{ padding: '0.15rem 0.25rem', minHeight: 'auto' }}
                          onClick={() => onSelect(item.key)}
                        >
                          {item.label}
                        </button>
                      ) : (
                        item.label
                      )}
                    </td>
                    <td className="dash-num">{numberFmt.format(item.value)}</td>
                    {showPercent && (
                      <td className="dash-num">
                        {total > 0 ? pctFmt.format(item.value / total) : '0%'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(footer || (onSelect && !empty)) && (
          <div className="dash-chart-foot">
            <span>{footer ?? ''}</span>
            {onSelect && !empty && <span>{t('dashboard.drillHint')}</span>}
          </div>
        )}
      </Card>
    </section>
  )
}
