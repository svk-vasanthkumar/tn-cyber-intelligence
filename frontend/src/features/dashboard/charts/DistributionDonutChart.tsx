import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useTranslation } from 'react-i18next'
import { formatNumber, formatPercent } from '../utils/format'
import { ChartCard, type ChartDatum } from './ChartCard'
import { useChartPalette, useChartReducedMotion } from './chartTheme'

export function DistributionDonutChart({
  title,
  subtitle,
  data,
  labelHeader,
  footer,
  selectedKey,
  onSelect,
  onClearSelection,
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  labelHeader: string
  footer?: string
  selectedKey?: string | null
  onSelect?: (key: string) => void
  onClearSelection?: () => void
}) {
  const { t, i18n } = useTranslation()
  const palette = useChartPalette()
  const reducedMotion = useChartReducedMotion()
  const total = data.reduce((sum, item) => sum + item.value, 0)

  const enriched = data.map((item, idx) => ({
    ...item,
    fill: item.color ?? palette.series[idx % palette.series.length],
    fillOpacity: selectedKey && selectedKey !== item.key ? 0.38 : 1,
  }))

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      data={data}
      tableHeaders={[labelHeader, t('dashboard.charts.countLabel')]}
      footer={footer}
      isEmpty={total === 0}
      selectedKey={selectedKey}
      onSelect={onSelect}
      onClearSelection={onClearSelection}
      showPercent
      renderChart={() => (
        <div className="dash-donut-layout">
          <div className="dash-donut-wrap" role="img" aria-label={title}>
            <ResponsiveContainer width="100%" height={224}>
              <PieChart>
                <Pie
                  data={enriched}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={86}
                  paddingAngle={2}
                  stroke={palette.surface}
                  strokeWidth={2}
                  isAnimationActive={!reducedMotion}
                  className={onSelect ? 'dash-clickable-bar' : undefined}
                  onClick={(entry) => {
                    const key = (entry as unknown as ChartDatum)?.key
                    if (onSelect && key) onSelect(key)
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const datum = payload[0].payload as ChartDatum
                    return (
                      <div className="dash-chart-tooltip">
                        <strong>{datum.label}</strong>
                        <div className="dash-chart-tooltip-row">
                          <span>{t('dashboard.charts.countLabel')}</span>
                          <span>
                            {formatNumber(datum.value, i18n.language)} (
                            {formatPercent(datum.value, total, i18n.language)})
                          </span>
                        </div>
                      </div>
                    )
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="dash-donut-center" aria-hidden="true">
              <strong>{formatNumber(total, i18n.language)}</strong>
              <small>{t('dashboard.charts.totalCenter')}</small>
            </div>
          </div>

          <ul className="dash-legend-list">
            {enriched.map((item) => {
              const content = (
                <>
                  <span className="dash-legend-label">
                    <span
                      className="dash-chart-dot"
                      style={{ background: item.fill }}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="dash-legend-val">
                    {formatNumber(item.value, i18n.language)} ·{' '}
                    {formatPercent(item.value, total, i18n.language)}
                  </span>
                </>
              )
              if (onSelect) {
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      className="dash-legend-item"
                      data-selected={selectedKey === item.key}
                      onClick={() => onSelect(item.key)}
                    >
                      {content}
                    </button>
                  </li>
                )
              }
              return (
                <li key={item.key} className="dash-legend-item">
                  {content}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    />
  )
}
