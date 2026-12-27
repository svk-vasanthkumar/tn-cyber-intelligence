import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import {
  ClipboardList,
  Fingerprint,
  FolderSearch,
  Layers,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { GraphNodeData } from './graphModel'
import { indicatorTypeLabel } from '../../dashboard/utils/format'

const kindIcon = {
  complaint: ClipboardList,
  indicator: Fingerprint,
  cluster: Layers,
  investigation: FolderSearch,
} as const

export function IntelGraphNode({ data }: NodeProps<Node<GraphNodeData>>) {
  const { t } = useTranslation()
  const Icon = kindIcon[data.kind]
  const typeLabel =
    data.kind === 'indicator' && data.subtype
      ? indicatorTypeLabel(data.subtype, t)
      : t('intelligence.graph.legend.' + data.kind)

  return (
    <div
      className="graph-node"
      data-kind={data.kind}
      data-selected={data.selected ? 'true' : undefined}
      data-dimmed={data.dimmed ? 'true' : undefined}
    >
      <Handle type="target" position={Position.Left} />
      <span className="graph-node-type">
        <Icon aria-hidden="true" />
        <span>{typeLabel}</span>
      </span>
      <span className="graph-node-label">{data.displayValue}</span>
      {data.subtitle && <span className="graph-node-sub">{data.subtitle}</span>}
      <Handle type="source" position={Position.Right} />
    </div>
  )
}
