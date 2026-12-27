import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Download,
  Maximize2,
  Network,
  RotateCcw,
  Table as TableIcon,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getRevision, services, subscribe } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { IndicatorType } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { Button, Checkbox, SearchInput, Select } from '../../../components/ui/Controls'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { Toast } from '../../../components/ui/Overlays'
import { indicatorTypeLabel } from '../../dashboard/utils/format'
import { downloadGraphJson } from '../utils/export'
import {
  GRAPH_LIMITS,
  buildRelationshipGraph,
  type GraphEdgeData,
  type GraphNodeData,
  type GraphScopeKind,
  type GraphSourceSnapshot,
} from './graphModel'
import { IntelGraphNode } from './GraphNodes'
import { GraphDetailPanel } from './GraphDetailPanel'
import '../../../styles/intelligence.css'

const nodeTypes = { intelNode: IntelGraphNode }

const indicatorTypes: IndicatorType[] = [
  'url',
  'domain',
  'ip_address',
  'email',
  'phone',
  'upi',
  'ethereum_candidate',
  'bitcoin_candidate',
  'social_profile',
  'messaging_link',
]

function GraphWorkspaceInner() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const revision = useSyncExternalStore(subscribe, getRevision)
  const { fitView } = useReactFlow()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawScope = searchParams.get('scope') as GraphScopeKind | null
  const scope: GraphScopeKind =
    rawScope === 'cluster' ||
    rawScope === 'complaint' ||
    rawScope === 'indicator' ||
    rawScope === 'overview'
      ? rawScope
      : 'cluster'
  const entityId = searchParams.get('id') ?? ''

  const [source, setSource] = useState<GraphSourceSnapshot | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [loading, setLoading] = useState(true)
  const [indicatorType, setIndicatorType] = useState<IndicatorType | ''>('')
  const [showClusters, setShowClusters] = useState(true)
  const [showInvestigations, setShowInvestigations] = useState(true)
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<'graph' | 'table'>('graph')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [dragPositions, setDragPositions] = useState<
    Map<string, { x: number; y: number }>
  >(new Map())
  const [toast, setToast] = useState('')

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      services.complaints.overview(),
      services.indicators.overview(),
      services.correlation.overview(),
      services.investigations.list({ limit: 200 }),
      services.correlation.graph(),
    ]).then(
      ([complaints, indicators, clusters, investigations, edges]) => {
        if (cancelled) return
        setSource({
          complaints,
          indicators,
          clusters,
          investigations: investigations.items,
          edges,
        })
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setError(err instanceof ServiceError ? err : new ServiceError('internal'))
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [revision])

  const entityOptions = useMemo(() => {
    if (!source) return []
    if (scope === 'cluster') {
      return source.clusters.map((item) => ({
        id: item.cluster.id,
        label: `${item.cluster.id} (${item.complaintCount})`,
      }))
    }
    if (scope === 'complaint') {
      return source.complaints.map((item) => ({
        id: item.complaint.id,
        label: item.complaint.reference,
      }))
    }
    if (scope === 'indicator') {
      return source.indicators
        .filter((item) => item.isShared)
        .sort((a, b) => b.complaintCount - a.complaintCount)
        .map((item) => ({
          id: item.indicator.id,
          label: `${item.indicator.id} · ${item.indicator.type} (${item.complaintCount})`,
        }))
    }
    return []
  }, [source, scope])

  const activeEntityId = entityId || entityOptions[0]?.id || ''

  const built = useMemo(() => {
    if (!source) return null
    return buildRelationshipGraph(source, {
      scope,
      entityId: activeEntityId,
      indicatorType,
      showClusters,
      showInvestigations,
    })
  }, [source, scope, activeEntityId, indicatorType, showClusters, showInvestigations])

  const highlightedIds = useMemo(() => {
    if (!built) return new Set<string>()
    const set = new Set<string>()
    const needle = search.trim().toLowerCase()
    if (needle) {
      for (const node of built.nodes) {
        if (
          node.data.ref.toLowerCase().includes(needle) ||
          node.data.displayValue.toLowerCase().includes(needle)
        ) {
          set.add(node.id)
        }
      }
      return set
    }
    if (selectedNodeId) {
      set.add(selectedNodeId)
      for (const edge of built.edges) {
        if (edge.source === selectedNodeId) set.add(edge.target)
        if (edge.target === selectedNodeId) set.add(edge.source)
      }
    }
    return set
  }, [built, search, selectedNodeId])

  const styledNodes: Node<GraphNodeData>[] = useMemo(() => {
    if (!built) return []
    const hasHighlight = highlightedIds.size > 0
    return built.nodes.map((node) => ({
      ...node,
      position: dragPositions.get(node.id) ?? node.position,
      data: {
        ...node.data,
        selected: node.id === selectedNodeId,
        dimmed: hasHighlight && !highlightedIds.has(node.id),
      },
    }))
  }, [built, dragPositions, highlightedIds, selectedNodeId])

  const styledEdges: Edge<GraphEdgeData>[] = useMemo(() => {
    if (!built) return []
    return built.edges.map((edge) => ({
      ...edge,
      selected: edge.id === selectedEdgeId,
      style: {
        strokeWidth: edge.id === selectedEdgeId ? 2.8 : 1.5,
      },
    }))
  }, [built, selectedEdgeId])

  const selectedNode =
    styledNodes.find((node) => node.id === selectedNodeId) ?? null
  const selectedEdge =
    styledEdges.find((edge) => edge.id === selectedEdgeId) ?? null

  const updateScope = (nextScope: GraphScopeKind, nextId = '') => {
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setDragPositions(new Map())
    const params = new URLSearchParams()
    params.set('scope', nextScope)
    if (nextId) params.set('id', nextId)
    setSearchParams(params, { replace: true })
  }

  const handleResetLayout = useCallback(() => {
    setDragPositions(new Map())
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    requestAnimationFrame(() => void fitView({ padding: 0.16 }))
  }, [fitView])

  async function handleExportJson() {
    if (!built) return
    downloadGraphJson({
      scope: `${scope}:${activeEntityId || 'overview'}`,
      truncated: built.truncated,
      limits: GRAPH_LIMITS,
      nodes: built.nodes.map((node) => ({
        id: node.id,
        kind: node.data.kind,
        ref: node.data.ref,
        displayValue: node.data.displayValue,
      })),
      edges: built.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        kind: edge.data?.kind ?? 'contains_indicator',
        explanation: edge.data?.explanation ?? '',
      })),
    })
    if (officer) {
      await services.correlation
        .logExport('graph_json', built.nodes.length, { officerId: officer.id })
        .catch(() => undefined)
    }
    setToast(t('intelligence.graph.exportJson'))
  }

  return (
    <div className="intel-root">
      <div className="intel-header">
        <div className="intel-header-text">
          <PageHeader
            title={t('shell.graph')}
            description={t('intelligence.graph.subtitle')}
          />
        </div>
        <div className="intel-header-actions">
          <Button
            tone={viewMode === 'graph' ? 'primary' : 'outline'}
            aria-pressed={viewMode === 'graph'}
            onClick={() => setViewMode('graph')}
          >
            <Network aria-hidden="true" />
            {t('intelligence.graph.viewGraph')}
          </Button>
          <Button
            tone={viewMode === 'table' ? 'primary' : 'outline'}
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
          >
            <TableIcon aria-hidden="true" />
            {t('intelligence.graph.viewTable')}
          </Button>
          <Button
            tone="outline"
            disabled={!built || built.nodes.length === 0}
            onClick={() => void handleExportJson()}
          >
            <Download aria-hidden="true" />
            {t('intelligence.graph.exportJson')}
          </Button>
        </div>
      </div>

      <Alert tone="info">{t('intelligence.prototypeBanner')}</Alert>

      <Card className="intel-panel">
        <div className="intel-filters-grid">
          <Select
            label={t('intelligence.graph.scopeLabel')}
            value={scope}
            onChange={(e) => updateScope(e.target.value as GraphScopeKind)}
          >
            <option value="cluster">{t('intelligence.graph.scopeCluster')}</option>
            <option value="complaint">
              {t('intelligence.graph.scopeComplaint')}
            </option>
            <option value="indicator">
              {t('intelligence.graph.scopeIndicator')}
            </option>
            <option value="overview">
              {t('intelligence.graph.scopeOverview')}
            </option>
          </Select>

          {scope !== 'overview' && (
            <Select
              label={t('intelligence.graph.selectEntity')}
              value={activeEntityId}
              onChange={(e) => updateScope(scope, e.target.value)}
            >
              {entityOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </Select>
          )}

          <Select
            label={t('intelligence.graph.typeFilter')}
            value={indicatorType}
            onChange={(e) =>
              setIndicatorType(e.target.value as IndicatorType | '')
            }
          >
            <option value="">
              {t('intelligence.indicators.filters.allTypes')}
            </option>
            {indicatorTypes.map((type) => (
              <option key={type} value={type}>
                {indicatorTypeLabel(type, t)}
              </option>
            ))}
          </Select>

          <SearchInput
            label={t('intelligence.graph.searchPlaceholder')}
            value={search}
            onValue={setSearch}
          />
        </div>
        <div className="row">
          <Checkbox
            checked={showClusters}
            label={t('intelligence.graph.showClusters')}
            onChange={(e) => setShowClusters(e.target.checked)}
          />
          <Checkbox
            checked={showInvestigations}
            label={t('intelligence.graph.showInvestigations')}
            onChange={(e) => setShowInvestigations(e.target.checked)}
          />
        </div>
      </Card>

      {loading && !built ? (
        <Card className="intel-panel">
          <Skeleton />
          <Skeleton />
        </Card>
      ) : error ? (
        <Card className="intel-panel">
          <ErrorState title={t('failed')}>
            <p>{t(error.translationKey)}</p>
          </ErrorState>
        </Card>
      ) : !built || built.nodes.length === 0 ? (
        <Card className="intel-panel">
          <EmptyState title={t('intelligence.graph.empty')} />
        </Card>
      ) : (
        <>
          {built.truncated && (
            <Alert tone="warning">
              {t('intelligence.graph.limitNotice', {
                maxNodes: GRAPH_LIMITS.maxNodes,
                maxEdges: GRAPH_LIMITS.maxEdges,
              })}
            </Alert>
          )}

          <div className="graph-layout">
            {viewMode === 'graph' ? (
              <Card className="graph-canvas-card">
                <div className="graph-toolbar">
                  <div className="row">
                    <Button
                      tone="outline"
                      onClick={() => void fitView({ padding: 0.16 })}
                    >
                      <Maximize2 aria-hidden="true" />
                      {t('intelligence.graph.fitView')}
                    </Button>
                    <Button tone="outline" onClick={handleResetLayout}>
                      <RotateCcw aria-hidden="true" />
                      {t('intelligence.graph.resetLayout')}
                    </Button>
                  </div>
                  <small>{t('intelligence.defangNotice')}</small>
                </div>

                <div className="graph-canvas-wrap">
                  <ReactFlow
                    nodes={styledNodes}
                    edges={styledEdges}
                    nodeTypes={nodeTypes}
                    fitView
                    fitViewOptions={{ padding: 0.16 }}
                    onNodeClick={(_, node) => {
                      setSelectedNodeId(node.id)
                      setSelectedEdgeId(null)
                    }}
                    onEdgeClick={(_, edge) => {
                      setSelectedEdgeId(edge.id)
                      setSelectedNodeId(null)
                    }}
                    onPaneClick={() => {
                      setSelectedNodeId(null)
                      setSelectedEdgeId(null)
                    }}
                    onNodeDragStop={(_, node) => {
                      setDragPositions((prev) => {
                        const next = new Map(prev)
                        next.set(node.id, node.position)
                        return next
                      })
                    }}
                    nodesConnectable={false}
                    deleteKeyCode={null}
                    aria-label={t('shell.graph')}
                  >
                    <Background />
                    <Controls showInteractive={false} />
                    <MiniMap pannable zoomable />
                  </ReactFlow>
                </div>

                <div className="graph-legend">
                  <span className="graph-legend-item">
                    <span className="graph-swatch" data-kind="complaint" />
                    {t('intelligence.graph.legend.complaint')}
                  </span>
                  <span className="graph-legend-item">
                    <span className="graph-swatch" data-kind="indicator" />
                    {t('intelligence.graph.legend.indicator')}
                  </span>
                  <span className="graph-legend-item">
                    <span className="graph-swatch" data-kind="cluster" />
                    {t('intelligence.graph.legend.cluster')}
                  </span>
                  <span className="graph-legend-item">
                    <span className="graph-swatch" data-kind="investigation" />
                    {t('intelligence.graph.legend.investigation')}
                  </span>
                </div>

                <div className="graph-status-bar">
                  <span>
                    {t('intelligence.graph.visibleCount', {
                      nodes: built.nodes.length,
                      edges: built.edges.length,
                      maxNodes: GRAPH_LIMITS.maxNodes,
                      maxEdges: GRAPH_LIMITS.maxEdges,
                    })}
                  </span>
                </div>
              </Card>
            ) : (
              <Card className="intel-panel">
                <div
                  className="table-wrap"
                  role="region"
                  aria-label={t('intelligence.graph.viewTable')}
                  tabIndex={0}
                >
                  <table className="intel-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('intelligence.graph.sourceRecord')}</th>
                        <th scope="col">{t('intelligence.graph.edgeType')}</th>
                        <th scope="col">{t('intelligence.graph.targetRecord')}</th>
                        <th scope="col">{t('intelligence.graph.explanation')}</th>
                        <th scope="col">
                          {t('intelligence.indicators.columns.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {built.edges.map((edge) => (
                        <tr key={edge.id}>
                          <td className="intel-mono">
                            {edge.data?.sourceRef ?? edge.source}
                          </td>
                          <td>
                            <span className="intel-badge">
                              {t(
                                'intelligence.graph.relations.' +
                                  (edge.data?.kind ?? 'contains_indicator'),
                              )}
                            </span>
                          </td>
                          <td className="intel-mono">
                            <span className="intel-defanged">
                              {edge.data?.targetRef ?? edge.target}
                            </span>
                          </td>
                          <td className="intel-wrap">
                            {edge.data?.explanation ?? '—'}
                          </td>
                          <td>
                            <Button
                              tone="ghost"
                              onClick={() => {
                                setSelectedEdgeId(edge.id)
                                setSelectedNodeId(null)
                              }}
                            >
                              {t('complaints.viewDetails')}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            <GraphDetailPanel
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              onClear={() => {
                setSelectedNodeId(null)
                setSelectedEdgeId(null)
              }}
            />
          </div>
        </>
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}

export function RelationshipGraphPage() {
  return (
    <ReactFlowProvider>
      <GraphWorkspaceInner />
    </ReactFlowProvider>
  )
}
