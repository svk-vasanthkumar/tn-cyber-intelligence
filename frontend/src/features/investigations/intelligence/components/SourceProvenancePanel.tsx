import { useTranslation } from 'react-i18next'
import type { SourceProvenance } from '../../../../types/domain/models'
import { Card } from '../../../../components/ui/Display'
import { formatIstDateTime } from '../../../dashboard/utils/format'

export function SourceProvenancePanel({
  provenance,
}: {
  provenance: SourceProvenance
}) {
  const { t, i18n } = useTranslation()
  return (
    <Card className="spc-panel">
      <div className="spc-panel-head">
        <h2>{t('specialists.provenanceTitle')}</h2>
        <span className="spc-badge">{t('specialists.syntheticBadge')}</span>
      </div>
      <dl className="spc-meta-grid">
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.sourceType')}</dt>
          <dd className="spc-mono">{provenance.sourceType}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.sourceId')}</dt>
          <dd className="spc-mono">{provenance.sourceId}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.fixtureId')}</dt>
          <dd className="spc-mono">{provenance.fixtureId ?? '—'}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.runId')}</dt>
          <dd className="spc-mono">{provenance.runId}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.method')}</dt>
          <dd className="spc-mono">{provenance.analysisMethod}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.analyzedAt')}</dt>
          <dd>{formatIstDateTime(provenance.analyzedAt, i18n.language)}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.complaints')}</dt>
          <dd>{provenance.complaintIds.length}</dd>
        </div>
        <div className="spc-meta-item">
          <dt>{t('specialists.provenance.indicators')}</dt>
          <dd>{provenance.indicatorIds.length}</dd>
        </div>
      </dl>
      <small>{t('specialists.provenance.note')}</small>
    </Card>
  )
}
