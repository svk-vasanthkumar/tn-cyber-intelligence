import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '../utils/format'
import { ChartCard, type ChartDatum } from './ChartCard'
import { useChartPalette, useChartReducedMotion } from './chartTheme'

export function TrendAreaChart({
  title,
  subtitle,
  data,
  footer,
  colorKey = 'primary',
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  footer?: string
  colorKey?: 'primary' | 'maroon' | 'info' | 'success'
}) {
  const { t, i18n } = useTranslation()
  const palette = useChartPalette()
  const reducedMotion = useChartReducedMotion()
  const stroke = palette[colorKey]

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      data={data}
      tableHeaders={[t('dashboard.charts.dateLabel'), t('dashboard.charts.countLabel')]}
      footer={footer}
      renderChart={() => (
        <div
          style={{ width: '100%', height: 248 }}
          role="img"
          aria-label={title}
        >
          <ResponsiveContainer width="100%" height={248}>
            <AreaChart
              data={data}
              margin={{ top: 12, right: 16, left: -8, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} />
              <XAxis
                dataKey="label"
                tick={{ fill: palette.axis, fontSize: 11 }}
                tickLine={{ stroke: palette.grid }}
                axisLine={{ stroke: palette.grid }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: palette.axis, fontSize: 11 }}
                tickLine={{ stroke: palette.grid }}
                axisLine={{ stroke: palette.grid }}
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
                        <span>{formatNumber(datum.value, i18n.language)}</span>
                      </div>
                    </div>
                  )
                }}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={stroke}
                strokeWidth={2}
                fill={stroke}
                fillOpacity={palette.mode === 'dark' ? 0.18 : 0.12}
                isAnimationActive={!reducedMotion}
                activeDot={{ r: 5, fill: stroke, stroke: palette.surface }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    />
  )
}
