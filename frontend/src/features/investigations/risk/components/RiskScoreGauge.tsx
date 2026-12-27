import { useTranslation } from 'react-i18next'
import type { RiskLevel } from '../../../../types/domain/models'
import { Card, RiskBadge } from '../../../../components/ui/Display'
import { statusTone } from '../../../dashboard/utils/format'

export function RiskScoreGauge({
  score,
  level,
  thresholds,
  rawScore,
  capped,
}: {
  score: number
  level: RiskLevel
  thresholds: readonly [number, number, number]
  rawScore?: number
  capped?: boolean
}) {
  const { t } = useTranslation()
  const clamped = Math.max(0, Math.min(100, score))
  const tone = statusTone(level)
  return (
    <Card className="rsk-panel">
      <div className="rsk-gauge-card">
        <div
          className="rsk-gauge-score"
          style={{ ['--tone' as string]: tone }}
        >
          <div>
            <strong>{clamped}</strong>
            <div>
              <small>/ 100</small>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="row">
            <RiskBadge risk={level} />
            {capped && rawScore !== undefined && (
              <span className="rsk-badge">
                {t('riskAssessments.rawScore')}: {rawScore} → {clamped}
              </span>
            )}
          </div>
          <div
            className="rsk-track"
            role="progressbar"
            aria-label={t('riskAssessments.finalScore')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped}
          >
            <div
              className="rsk-fill"
              style={{
                width: `${clamped}%`,
                ['--tone' as string]: tone,
              }}
            />
          </div>
          <div className="rsk-thresholds">
            <span>0 (Low)</span>
            <span>{thresholds[0]} (Medium)</span>
            <span>{thresholds[1]} (High)</span>
            <span>{thresholds[2]} (Critical)</span>
            <span>100</span>
          </div>
        </div>
      </div>
    </Card>
  )
}
