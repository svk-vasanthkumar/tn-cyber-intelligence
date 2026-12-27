import { useMemo } from 'react'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Maximize2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AgentExecution, AgentName } from '../../../types/domain/models'
import { WORKFLOW_AGENTS } from '../../../services/mock/workflowDefinition'
import { Button } from '../../../components/ui/Controls'
import { Card } from '../../../components/ui/Display'
import { statusLabel, statusTone } from '../../dashboard/utils/format'

interface AgentNodeData extends Record<string, unknown> {
  order: number
  agentId: AgentName
  title: string
  statusText: string
  tone: string
  conditional: boolean
  fallback: boolean
  selected: boolean
}

function WorkflowAgentNode({ data }: NodeProps<Node<AgentNodeData>>) {
  return (
    <div
      className="agt-node"
      data-selected={data.selected}
      style={{ ['--tone' as string]: data.tone }}
    >
      <Handle type="target" position={Position.Left} />
      <div className="agt-node-top">
        <span>#{data.order}</span>
        <span>{data.fallback ? 'fallback' : data.conditional ? 'cond.' : 'step'}</span>
      </div>
      <div className="agt-node-title">{data.title}</div>
      <div className="agt-node-status">{data.statusText}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  )
}

const nodeTypes = { agentNode: WorkflowAgentNode }

function GraphCanvas({
  executions,
  selectedAgent,
  onSelect,
}: {
  executions: AgentExecution[]
  selectedAgent: AgentName | null
  onSelect: (agent: AgentName) => void
}) {
  const { t } = useTranslation()
  const { fitView } = useReactFlow()
  const execMap = useMemo(
    () => new Map(executions.map((row) => [row.agent, row])),
    [executions],
  )

  const { nodes, edges } = useMemo(() => {
    const rowY = [30, 210]
    const colX = [20, 245, 470, 695, 920]
    const nodesList: Node<AgentNodeData>[] = WORKFLOW_AGENTS.map((def, idx) => {
      const exec = execMap.get(def.id)
      const status = exec?.status ?? 'waiting'
      const row = idx < 5 ? 0 : 1
      const col = idx < 5 ? idx : idx - 5
      return {
        id: def.id,
        type: 'agentNode',
        position: { x: colX[col], y: rowY[row] },
        data: {
          order: def.order,
          agentId: def.id,
          title: t('agents.names.' + def.id),
          statusText: statusLabel(status, t),
          tone: statusTone(status),
          conditional: def.conditional,
          fallback: exec?.executionMode === 'fallback',
          selected: selectedAgent === def.id,
        },
        draggable: false,
      }
    })
    const edgesList: Edge[] = WORKFLOW_AGENTS.slice(1).map((def, idx) => {
      const prev = WORKFLOW_AGENTS[idx]
      const targetExec = execMap.get(def.id)
      const active =
        targetExec?.status === 'running' || targetExec?.status === 'completed'
      return {
        id: `${prev.id}->${def.id}`,
        source: prev.id,
        target: def.id,
        label: def.conditional ? 'cond.' : undefined,
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: {
          stroke: active ? 'var(--primary)' : 'var(--border)',
          strokeWidth: active ? 2 : 1.5,
          strokeDasharray: def.conditional ? '5 4' : undefined,
        },
      }
    })
    return { nodes: nodesList, edges: edgesList }
  }, [execMap, selectedAgent, t])

  return (
    <Card className="agt-panel">
      <div className="agt-panel-head">
        <div>
          <h2>{t('agents.graph.title')}</h2>
          <small>{t('agents.graph.subtitle')}</small>
        </div>
        <Button tone="outline" onClick={() => void fitView({ padding: 0.18 })}>
          <Maximize2 size={15} aria-hidden="true" />
          {t('agents.graph.fit')}
        </Button>
      </div>

      <div className="agt-graph-wrap">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          onNodeClick={(_, node) => onSelect(node.id as AgentName)}
          nodesConnectable={false}
          elementsSelectable
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={18} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      <div className="agt-legend" aria-label={t('agents.graph.legend')}>
        {(['waiting', 'running', 'completed', 'skipped', 'failed', 'cancelled'] as const).map(
          (status) => (
            <span
              key={status}
              className="agt-badge"
              style={{ ['--tone' as string]: statusTone(status) }}
            >
              {statusLabel(status, t)}
            </span>
          ),
        )}
      </div>

      <div
        className="table-wrap"
        role="region"
        aria-label={t('agents.views.table')}
        tabIndex={0}
      >
        <table className="agt-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t('agents.timeline.filterAgent')}</th>
              <th scope="col">{t('agents.pipeline.dependencies')}</th>
              <th scope="col">{t('agents.detail.status')}</th>
              <th scope="col" className="agt-num">
                {t('agents.detail.elapsed')}
              </th>
            </tr>
          </thead>
          <tbody>
            {WORKFLOW_AGENTS.map((def) => {
              const exec = execMap.get(def.id)
              const status = exec?.status ?? 'waiting'
              return (
                <tr key={def.id}>
                  <td>{def.order}</td>
                  <td>
                    <button
                      type="button"
                      className="btn outline"
                      onClick={() => onSelect(def.id)}
                    >
                      {t('agents.names.' + def.id)}
                    </button>
                  </td>
                  <td className="agt-mono">
                    {def.dependencies.length > 0
                      ? def.dependencies.join(', ')
                      : 'START'}
                  </td>
                  <td>
                    <span
                      className="agt-badge"
                      style={{ ['--tone' as string]: statusTone(status) }}
                    >
                      {statusLabel(status, t)}
                    </span>
                  </td>
                  <td className="agt-num">
                    {exec?.elapsedMs !== undefined && exec.elapsedMs !== null
                      ? `${exec.elapsedMs} ms`
                      : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function AgentWorkflowGraph(props: {
  executions: AgentExecution[]
  selectedAgent: AgentName | null
  onSelect: (agent: AgentName) => void
}) {
  return (
    <ReactFlowProvider>
      <GraphCanvas {...props} />
    </ReactFlowProvider>
  )
}
