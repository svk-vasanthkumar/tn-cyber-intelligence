import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '../utils/format'
import { ChartCard, type ChartDatum } from './ChartCard'
import {
  truncateAxisLabel,
  useChartPalette,
  useChartReducedMotion,
} from './chartTheme'

export function CategoryBarChart({
  title,
  subtitle,
  data,
  labelHeader,
  horizontal = false,
  footer,
  selectedKey,
  onSelect,
  onClearSelection,
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  labelHeader: string
  horizontal?: boolean
  footer?: string
  selectedKey?: string | null
  onSelect?: (key: string) => void
  onClearSelection?: () => void
}) {
  const { t, i18n } = useTranslation()
  const palette = useChartPalette()
  const reducedMotion = useChartReducedMotion()
  const isTamil = i18n.language.startsWith('ta')
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 560px)').matches,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const media = window.matchMedia('(max-width: 560px)')
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const effectiveHorizontal = horizontal || (isNarrow && data.length > 4)

  const enriched = data.map((item, idx) => ({
    ...item,
    fill: item.color ?? palette.series[idx % palette.series.length],
    fillOpacity: selectedKey && selectedKey !== item.key ? 0.42 : 1,
  }))

  const height = effectiveHorizontal ? Math.max(248, data.length * 36 + 32) : 248

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      data={data}
      tableHeaders={[labelHeader, t('dashboard.charts.countLabel')]}
      footer={footer}
      selectedKey={selectedKey}
      onSelect={onSelect}
      onClearSelection={onClearSelection}
      showPercent
      renderChart={() => (
        <div style={{ width: '100%', height }} role="img" aria-label={title}>
          <ResponsiveContainer key={effectiveHorizontal ? 'h' : 'v'} width="100%" height={height}>
            {effectiveHorizontal ? (
              <BarChart
                key="horizontal"
                data={enriched}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 4, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke={palette.grid}
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: palette.axis, fontSize: 11 }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={{ stroke: palette.grid }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={isTamil ? 138 : 112}
                  tick={{ fill: palette.ink, fontSize: 11 }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={false}
                  tickFormatter={(v: string) =>
                    truncateAxisLabel(v, isTamil ? 16 : 18)
                  }
                />
                <Tooltip
                  cursor={{ fill: palette.grid, fillOpacity: 0.35 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const datum = payload[0].payload as ChartDatum
                    return (
                      <div className="dash-chart-tooltip">
                        <strong>{datum.label}</strong>
                        <div className="dash-chart-tooltip-row">
                          <span>{t('dashboard.charts.countLabel')}</span>
                          <span>{formatNumber(datum.value, i18n.language)}</span>
                        </div>
                      </div>
                    )
                  }}
                />
                <Bar
                  dataKey="value"
                  radius={[0, 4, 4, 0]}
                  barSize={20}
                  isAnimationActive={!reducedMotion}
                  className={onSelect ? 'dash-clickable-bar' : undefined}
                  onClick={(entry) => {
                    const key = (entry as unknown as ChartDatum)?.key
                    if (onSelect && key) onSelect(key)
                  }}
                />
              </BarChart>
            ) : (
              <BarChart
                key="vertical"
                data={enriched}
                margin={{ top: 12, right: 24, left: 0, bottom: isTamil ? 36 : 24 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={palette.grid}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: palette.ink, fontSize: 11 }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={false}
                  interval={0}
                  angle={data.length > 5 ? -28 : 0}
                  textAnchor={data.length > 5 ? 'end' : 'middle'}
                  height={data.length > 5 ? 58 : 30}
                  tickFormatter={(v: string) =>
                    truncateAxisLabel(v, isTamil ? 11 : 12)
                  }
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: palette.axis, fontSize: 11 }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={{ stroke: palette.grid }}
                />
                <Tooltip
                  cursor={{ fill: palette.grid, fillOpacity: 0.35 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const datum = payload[0].payload as ChartDatum
                    return (
                      <div className="dash-chart-tooltip">
                        <strong>{datum.label}</strong>
                        <div className="dash-chart-tooltip-row">
                          <span>{t('dashboard.charts.countLabel')}</span>
                          <span>{formatNumber(datum.value, i18n.language)}</span>
                        </div>
                      </div>
                    )
                  }}
                />
                <Bar
                  dataKey="value"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={44}
                  isAnimationActive={!reducedMotion}
                  className={onSelect ? 'dash-clickable-bar' : undefined}
                  onClick={(entry) => {
                    const key = (entry as unknown as ChartDatum)?.key
                    if (onSelect && key) onSelect(key)
                  }}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    />
  )
}
