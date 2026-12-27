import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Edge, Node } from '@xyflow/react'
import { Button } from '../../../components/ui/Controls'
import { Card } from '../../../components/ui/Display'
import type { GraphEdgeData, GraphNodeData } from './graphModel'
import { indicatorTypeLabel } from '../../dashboard/utils/format'

export function GraphDetailPanel({
  selectedNode,
  selectedEdge,
  onClear,
}: {
  selectedNode: Node<GraphNodeData> | null
  selectedEdge: Edge<GraphEdgeData> | null
  onClear: () => void
}) {
  const { t } = useTranslation()

  return (
    <Card className="graph-detail">
      <div className="intel-panel-head">
        <h2>{t('intelligence.graph.detailTitle')}</h2>
        {(selectedNode || selectedEdge) && (
          <Button tone="ghost" onClick={onClear}>
            <X aria-hidden="true" />
            {t('intelligence.graph.clearSelection')}
          </Button>
        )}
      </div>

      {!selectedNode && !selectedEdge && (
        <p>{t('intelligence.graph.selectHint')}</p>
      )}

      {selectedNode && (
        <dl className="intel-meta-grid">
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.nodeType')}</dt>
            <dd>
              {selectedNode.data.kind === 'indicator' && selectedNode.data.subtype
                ? `${t('intelligence.graph.legend.indicator')} · ${indicatorTypeLabel(selectedNode.data.subtype, t)}`
                : t('intelligence.graph.legend.' + selectedNode.data.kind)}
            </dd>
          </div>
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.recordRef')}</dt>
            <dd className="intel-mono">{selectedNode.data.ref}</dd>
          </div>
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.displayValue')}</dt>
            <dd>
              <span className="intel-defanged">
                {selectedNode.data.displayValue}
              </span>
            </dd>
          </div>
          {selectedNode.data.subtitle && (
            <div className="intel-meta-item">
              <dt>{t('dashboard.tables.summary')}</dt>
              <dd>{selectedNode.data.subtitle}</dd>
            </div>
          )}
        </dl>
      )}

      {selectedNode?.data.detailPath && (
        <Link className="btn primary" to={selectedNode.data.detailPath}>
          {t('intelligence.graph.openDetails')}
        </Link>
      )}

      {selectedEdge && selectedEdge.data && (
        <dl className="intel-meta-grid">
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.edgeType')}</dt>
            <dd>
              {t('intelligence.graph.relations.' + selectedEdge.data.kind)}
            </dd>
          </div>
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.sourceRecord')}</dt>
            <dd className="intel-mono">{selectedEdge.data.sourceRef}</dd>
          </div>
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.targetRecord')}</dt>
            <dd className="intel-mono">{selectedEdge.data.targetRef}</dd>
          </div>
          <div className="intel-meta-item">
            <dt>{t('intelligence.graph.explanation')}</dt>
            <dd>{selectedEdge.data.explanation}</dd>
          </div>
        </dl>
      )}

      <small>{t('intelligence.graph.noExternalNote')}</small>
    </Card>
  )
}
