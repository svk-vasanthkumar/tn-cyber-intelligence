import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Background,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Download, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiCorrelation } from '../../../services'
import type { ApiGraphSnapshot } from '../../../services/http/mappers/correlation'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { triggerTextDownload } from '../../complaints/connected/apiErrorText'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import '../../../styles/connection.css'

const INTEL_TABS = [
  { to: '/intelligence/correlation', labelKey: 'dashSimple.actions.relatedComplaints' },
  { to: '/intelligence/indicators', labelKey: 'dashSimple.actions.indicators' },
  { to: '/intelligence/graph', labelKey: 'shell.graph' },
  { to: '/intelligence/repository', labelKey: 'v3.nav.intelligenceRepository' },
]

const MAX_NODES = 150
const MAX_EDGES = 300

export function ConnectedRelationshipGraphPage() {
  const { t } = useTranslation()
  const [minComplaints, setMinComplaints] = useState(2)
  const [search, setSearch] = useState('')

  const { data: snapshot, loading, errorKey, reload } = useApiQuery(
    `graph:${minComplaints}`,
    (signal) => apiCorrelation.graph({ minComplaints, limit: 100, signal }),
  )

  const layout = useMemo(() => {
    if (!snapshot) {
      return {
        nodes: [] as Node[],
        edges: [] as Edge[],
        visibleNodes: [] as ApiGraphSnapshot['nodes'],
        visibleEdges: [] as ApiGraphSnapshot['edges'],
        truncated: false,
      }
    }
    const query = search.trim().toLowerCase()
    const filteredNodes = query
      ? snapshot.nodes.filter(
          (n) =>
            n.displayLabel.toLowerCase().includes(query) ||
            n.type.toLowerCase().includes(query) ||
            n.label.toLowerCase().includes(query),
        )
      : snapshot.nodes
    const truncated =
      filteredNodes.length > MAX_NODES || snapshot.edges.length > MAX_EDGES
    const visibleNodes = filteredNodes.slice(0, MAX_NODES)
    const allowedIds = new Set(visibleNodes.map((n) => n.id))
    const visibleEdges = snapshot.edges
      .filter((e) => allowedIds.has(e.source) && allowedIds.has(e.target))
      .slice(0, MAX_EDGES)

    const complaints = visibleNodes.filter((n) => n.isComplaint)
    const indicators = visibleNodes.filter((n) => !n.isComplaint)

    const nodes: Node[] = [
      ...complaints.map((n, idx) => ({
        id: n.id,
        position: { x: 40, y: 40 + idx * 84 },
        data: { label: `${n.displayLabel} (complaint)` },
      })),
      ...indicators.map((n, idx) => ({
        id: n.id,
        position: { x: 380, y: 40 + idx * 84 },
        data: { label: `${n.displayLabel} (${n.type})` },
      })),
    ]

    const edges: Edge[] = visibleEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.relationship,
    }))

    return { nodes, edges, visibleNodes, visibleEdges, truncated }
  }, [snapshot, search])

  const nodeLabelById = useMemo(() => {
    const map = new Map<string, string>()
    if (snapshot) {
      for (const node of snapshot.nodes) map.set(node.id, node.displayLabel)
    }
    return map
  }, [snapshot])

  const handleExportJson = () => {
    if (!snapshot) return
    const payload = {
      source: 'tn-cyber-intelligence-correlation-graph',
      classification: 'preliminary_unverified_not_certified_evidence',
      exportedAt: new Date().toISOString(),
      truncated: layout.truncated,
      limits: { maxNodes: MAX_NODES, maxEdges: MAX_EDGES },
      totalNodes: snapshot.totalNodes,
      totalEdges: snapshot.totalEdges,
      nodes: layout.visibleNodes.map((n) => ({
        id: n.id,
        type: n.type,
        displayLabel: n.displayLabel,
      })),
      edges: layout.visibleEdges,
    }
    triggerTextDownload(
      JSON.stringify(payload, null, 2),
      'tn-cyber-api-relationship-graph.json',
      'application/json;charset=utf-8',
    )
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.graph')}
        description={t('apiData.graph.description')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" disabled={loading} onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('complaints.refresh')}
          </Button>
          {snapshot && snapshot.totalNodes > 0 && (
            <Button tone="outline" onClick={handleExportJson}>
              <Download size={16} aria-hidden="true" />
              {t('apiData.graph.exportJson')}
            </Button>
          )}
          <Link className="btn outline" to="/intelligence/correlation">
            {t('apiData.correlation.backToCorrelation')}
          </Link>
        </div>
      </PageHeader>

      <Alert tone="info">{t('apiData.graph.bipartiteNotice')}</Alert>
      <SectionTabs items={INTEL_TABS} />
      {layout.truncated && (
        <Alert tone="warning">
          {t('apiData.graph.truncatedNotice', {
            maxNodes: MAX_NODES,
            maxEdges: MAX_EDGES,
          })}
        </Alert>
      )}

      <Card className="shell-panel stack">
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="api-graph-min">{t('apiData.correlation.minComplaints')}</label>
            <select
              id="api-graph-min"
              value={minComplaints}
              onChange={(e) => setMinComplaints(Number(e.target.value))}
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}+</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="api-graph-search">{t('apiData.graph.searchLabel')}</label>
            <input
              id="api-graph-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('apiData.graph.searchPlaceholder')}
            />
          </div>
          {snapshot && (
            <div className="row" style={{ gap: '0.5rem' }}>
              <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                {t('apiData.graph.nodeCount', { count: layout.visibleNodes.length })}
              </span>
              <span className="conn-badge" style={{ ['--tone' as string]: 'var(--info)' }}>
                {t('apiData.graph.edgeCount', { count: layout.visibleEdges.length })}
              </span>
            </div>
          )}
        </div>

        {loading && <LoadingSpinner />}
        {!loading && errorKey && (
          <div className="stack">
            <Alert tone="error">{t(errorKey)}</Alert>
            <div>
              <Button tone="outline" onClick={reload}>
                {t('retry')}
              </Button>
            </div>
          </div>
        )}

        {!loading && !errorKey && snapshot && layout.visibleNodes.length === 0 && (
          <Alert tone="info">{t('apiData.graph.emptyState')}</Alert>
        )}

        {!loading && !errorKey && snapshot && layout.visibleNodes.length > 0 && (
          <div
            style={{ width: '100%', height: '420px', border: '1px solid var(--border)', borderRadius: '0.5rem' }}
            role="region"
            aria-label={t('apiData.graph.canvasLabel')}
          >
            <ReactFlow
              nodes={layout.nodes}
              edges={layout.edges}
              fitView
              nodesDraggable={false}
              nodesConnectable={false}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        )}
      </Card>

      {!loading && !errorKey && snapshot && layout.visibleEdges.length > 0 && (
        <Card className="shell-panel stack">
          <h2>{t('apiData.graph.tableHeading')}</h2>
          <div className="table-wrap" role="region" aria-label={t('apiData.graph.tableHeading')} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('apiData.graph.colSource')}</th>
                  <th scope="col">{t('apiData.graph.colRelationship')}</th>
                  <th scope="col">{t('apiData.graph.colTarget')}</th>
                </tr>
              </thead>
              <tbody>
                {layout.visibleEdges.map((edge) => (
                  <tr key={edge.id}>
                    <td className="conn-mono">{nodeLabelById.get(edge.source) ?? edge.source}</td>
                    <td>{edge.relationship}</td>
                    <td className="conn-mono">{nodeLabelById.get(edge.target) ?? edge.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
