import { AlertTriangle, Info, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { SpecialistObservation } from '../../../../types/domain/models'

function severityIcon(severity: SpecialistObservation['severity']) {
  if (severity === 'warning') return <AlertTriangle size={14} aria-hidden="true" />
  if (severity === 'notice') return <ShieldAlert size={14} aria-hidden="true" />
  return <Info size={14} aria-hidden="true" />
}

function severityTone(severity: SpecialistObservation['severity']) {
  if (severity === 'warning') return 'var(--warning)'
  if (severity === 'notice') return 'var(--info)'
  return 'var(--muted)'
}

export function SpecialistObservationCard({
  observation,
}: {
  observation: SpecialistObservation
}) {
  const { t } = useTranslation()
  return (
    <article className="spc-obs-card">
      <div className="spc-obs-head">
        <h3>
          {t(observation.titleKey, {
            defaultValue: observation.code.replaceAll('_', ' '),
          })}
        </h3>
        <div className="spc-chips">
          <span
            className="spc-badge"
            style={{ ['--tone' as string]: severityTone(observation.severity) }}
          >
            {severityIcon(observation.severity)}
            {observation.severity}
          </span>
          <span className="spc-badge">{t('specialists.preliminaryBadge')}</span>
        </div>
      </div>

      <p>{observation.description}</p>

      {observation.excerpt && (
        <div className="spc-obs-excerpt">{observation.excerpt}</div>
      )}

      <div className="spc-chips">
        <small className="spc-mono">
          {t('specialists.provenance.sourceId')}: {observation.sourceReference}
        </small>
        <small className="spc-mono">
          code: {observation.code}
        </small>
        {observation.relatedComplaintIds.slice(0, 3).map((cid) => (
          <Link
            key={cid}
            className="spc-badge"
            to={`/complaints/${encodeURIComponent(cid)}`}
          >
            {cid}
          </Link>
        ))}
        {observation.relatedIndicatorIds.slice(0, 2).map((indId) => (
          <Link
            key={indId}
            className="spc-badge"
            to={`/intelligence/indicators/${encodeURIComponent(indId)}`}
          >
            {indId}
          </Link>
        ))}
      </div>
    </article>
  )
}
