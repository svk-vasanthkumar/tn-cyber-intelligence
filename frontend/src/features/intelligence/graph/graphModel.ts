import type { Edge, Node } from '@xyflow/react'
import type {
  ClusterOverviewItem,
  ComplaintOverviewItem,
  IndicatorOverviewItem,
  IndicatorType,
  Investigation,
} from '../../../types/domain/models'
import { defangIndicator } from '../../../services/mock/complaintValidation'

export const GRAPH_LIMITS = {
  maxNodes: 150,
  maxEdges: 300,
} as const

export type GraphScopeKind = 'cluster' | 'complaint' | 'indicator' | 'overview'
export type GraphNodeKind = 'complaint' | 'indicator' | 'cluster' | 'investigation'
export type GraphEdgeKind =
  'contains_indicator' | 'in_cluster' | 'references_scope'

export interface GraphNodeData extends Record<string, unknown> {
  entityId: string
  kind: GraphNodeKind
  subtype?: string
  ref: string
  displayValue: string
  subtitle?: string
  detailPath?: string
  selected?: boolean
  dimmed?: boolean
}

export interface GraphEdgeData extends Record<string, unknown> {
  kind: GraphEdgeKind
  sourceRef: string
  targetRef: string
  explanation: string
}

export interface BuiltGraph {
  nodes: Node<GraphNodeData>[]
  edges: Edge<GraphEdgeData>[]
  truncated: boolean
  totalCandidateNodes: number
  totalCandidateEdges: number
}

export interface GraphSourceSnapshot {
  complaints: ComplaintOverviewItem[]
  indicators: IndicatorOverviewItem[]
  clusters: ClusterOverviewItem[]
  investigations: Investigation[]
  edges: { sourceId: string; targetId: string; kind: 'contains_indicator' }[]
}

export function buildRelationshipGraph(
  source: GraphSourceSnapshot,
  options: {
    scope: GraphScopeKind
    entityId: string
    indicatorType: IndicatorType | ''
    showClusters: boolean
    showInvestigations: boolean
  },
): BuiltGraph {
  const complaintMap = new Map(
    source.complaints.map((item) => [item.complaint.id, item]),
  )
  const indicatorMap = new Map(
    source.indicators.map((item) => [item.indicator.id, item]),
  )
  const clusterMap = new Map(
    source.clusters.map((item) => [item.cluster.id, item]),
  )

  const selectedComplaints = new Set<string>()
  const selectedIndicators = new Set<string>()
  const selectedClusters = new Set<string>()
  const selectedInvestigations = new Set<string>()

  if (options.scope === 'cluster') {
    const cluster =
      clusterMap.get(options.entityId) ?? source.clusters[0]
    if (cluster) {
      selectedClusters.add(cluster.cluster.id)
      for (const cid of cluster.cluster.complaintIds) selectedComplaints.add(cid)
      for (const indId of cluster.cluster.indicatorIds) {
        const ind = indicatorMap.get(indId)
        if (!options.indicatorType || ind?.indicator.type === options.indicatorType) {
          selectedIndicators.add(indId)
        }
      }
    }
  } else if (options.scope === 'complaint') {
    const complaint =
      complaintMap.get(options.entityId) ?? source.complaints[0]
    if (complaint) {
      const cid = complaint.complaint.id
      selectedComplaints.add(cid)
      for (const edge of source.edges) {
        if (edge.sourceId !== cid) continue
        const ind = indicatorMap.get(edge.targetId)
        if (options.indicatorType && ind?.indicator.type !== options.indicatorType) {
          continue
        }
        selectedIndicators.add(edge.targetId)
      }
      for (const cl of source.clusters) {
        if (cl.cluster.complaintIds.includes(cid)) {
          selectedClusters.add(cl.cluster.id)
        }
      }
    }
  } else if (options.scope === 'indicator') {
    const indicator =
      indicatorMap.get(options.entityId) ??
      source.indicators.find((i) => i.isShared) ??
      source.indicators[0]
    if (indicator) {
      const indId = indicator.indicator.id
      if (!options.indicatorType || indicator.indicator.type === options.indicatorType) {
        selectedIndicators.add(indId)
        for (const edge of source.edges) {
          if (edge.targetId === indId) selectedComplaints.add(edge.sourceId)
        }
        for (const cl of source.clusters) {
          if (cl.cluster.indicatorIds.includes(indId)) {
            selectedClusters.add(cl.cluster.id)
          }
        }
      }
    }
  } else {
    // Bounded overview: top shared indicators and their complaints
    const shared = source.indicators
      .filter(
        (item) =>
          item.isShared &&
          (!options.indicatorType || item.indicator.type === options.indicatorType),
      )
      .sort((a, b) => b.complaintCount - a.complaintCount)
      .slice(0, 12)
    for (const ind of shared) {
      selectedIndicators.add(ind.indicator.id)
      for (const edge of source.edges) {
        if (edge.targetId === ind.indicator.id) {
          selectedComplaints.add(edge.sourceId)
        }
      }
      for (const cid of ind.clusterIds) selectedClusters.add(cid)
    }
  }

  if (options.showInvestigations) {
    for (const inv of source.investigations) {
      if (
        (inv.scope.kind === 'complaint' &&
          selectedComplaints.has(inv.scope.complaintId)) ||
        (inv.scope.kind === 'cluster' &&
          selectedClusters.has(inv.scope.clusterId))
      ) {
        selectedInvestigations.add(inv.id)
      }
    }
  }

  const candidateNodes: Node<GraphNodeData>[] = []
  const candidateEdges: Edge<GraphEdgeData>[] = []

  const sortedComplaints = Array.from(selectedComplaints).sort((a, b) =>
    a.localeCompare(b),
  )
  const sortedIndicators = Array.from(selectedIndicators).sort((a, b) =>
    a.localeCompare(b),
  )
  const sortedClusters = options.showClusters
    ? Array.from(selectedClusters).sort((a, b) => a.localeCompare(b))
    : []
  const sortedInvestigations = options.showInvestigations
    ? Array.from(selectedInvestigations).sort((a, b) => a.localeCompare(b))
    : []

  const X_COMPLAINT = 40
  const X_INDICATOR = 360
  const X_CONTEXT = 690
  const ROW_H = 104

  sortedComplaints.forEach((cid, idx) => {
    const item = complaintMap.get(cid)
    if (!item) return
    candidateNodes.push({
      id: `complaint:${cid}`,
      type: 'intelNode',
      position: { x: X_COMPLAINT, y: 40 + idx * ROW_H },
      data: {
        entityId: cid,
        kind: 'complaint',
        ref: item.complaint.reference,
        displayValue: item.complaint.reference,
        subtitle: item.complaint.district,
        detailPath: `/complaints/${encodeURIComponent(cid)}`,
      },
    })
  })

  sortedIndicators.forEach((indId, idx) => {
    const item = indicatorMap.get(indId)
    if (!item) return
    const defanged = defangIndicator(item.indicator.normalized)
    candidateNodes.push({
      id: `indicator:${indId}`,
      type: 'intelNode',
      position: { x: X_INDICATOR, y: 40 + idx * ROW_H },
      data: {
        entityId: indId,
        kind: 'indicator',
        subtype: item.indicator.type,
        ref: indId,
        displayValue: defanged,
        subtitle: `${item.complaintCount} complaints`,
        detailPath: `/intelligence/indicators/${encodeURIComponent(indId)}`,
      },
    })
  })

  let contextRow = 0
  sortedClusters.forEach((clusterId) => {
    const item = clusterMap.get(clusterId)
    if (!item) return
    candidateNodes.push({
      id: `cluster:${clusterId}`,
      type: 'intelNode',
      position: { x: X_CONTEXT, y: 40 + contextRow * ROW_H },
      data: {
        entityId: clusterId,
        kind: 'cluster',
        ref: clusterId,
        displayValue: clusterId,
        subtitle: `${item.complaintCount} complaints · ${item.sharedIndicatorCount} indicators`,
        detailPath: `/intelligence/correlation/${encodeURIComponent(clusterId)}`,
      },
    })
    contextRow++
  })

  sortedInvestigations.forEach((invId) => {
    const inv = source.investigations.find((item) => item.id === invId)
    if (!inv) return
    candidateNodes.push({
      id: `investigation:${invId}`,
      type: 'intelNode',
      position: { x: X_CONTEXT, y: 40 + contextRow * ROW_H },
      data: {
        entityId: invId,
        kind: 'investigation',
        ref: invId,
        displayValue: invId,
        subtitle: inv.status,
        detailPath: `/investigations/${encodeURIComponent(invId)}`,
      },
    })
    contextRow++
  })

  const totalCandidateNodes = candidateNodes.length
  const visibleNodes = candidateNodes.slice(0, GRAPH_LIMITS.maxNodes)
  const visibleNodeIds = new Set(visibleNodes.map((n) => n.id))

  for (const edge of source.edges) {
    const sId = `complaint:${edge.sourceId}`
    const tId = `indicator:${edge.targetId}`
    if (!visibleNodeIds.has(sId) || !visibleNodeIds.has(tId)) continue
    const cRef = complaintMap.get(edge.sourceId)?.complaint.reference ?? edge.sourceId
    const indRaw = indicatorMap.get(edge.targetId)?.indicator.normalized ?? edge.targetId
    const indSafe = defangIndicator(indRaw)
    candidateEdges.push({
      id: `occ:${edge.sourceId}:${edge.targetId}`,
      source: sId,
      target: tId,
      data: {
        kind: 'contains_indicator',
        sourceRef: cRef,
        targetRef: indSafe,
        explanation: `${cRef} contains indicator ${indSafe}.`,
      },
    })
  }

  for (const clusterId of sortedClusters) {
    const cl = clusterMap.get(clusterId)
    if (!cl) continue
    const tId = `cluster:${clusterId}`
    if (!visibleNodeIds.has(tId)) continue
    for (const cid of cl.cluster.complaintIds) {
      const sId = `complaint:${cid}`
      if (!visibleNodeIds.has(sId)) continue
      const cRef = complaintMap.get(cid)?.complaint.reference ?? cid
      candidateEdges.push({
        id: `clu:${cid}:${clusterId}`,
        source: sId,
        target: tId,
        data: {
          kind: 'in_cluster',
          sourceRef: cRef,
          targetRef: clusterId,
          explanation: `${cRef} is a member of correlation cluster ${clusterId}.`,
        },
      })
    }
  }

  for (const invId of sortedInvestigations) {
    const inv = source.investigations.find((item) => item.id === invId)
    if (!inv) continue
    const tId = `investigation:${invId}`
    if (!visibleNodeIds.has(tId)) continue
    const sId =
      inv.scope.kind === 'complaint'
        ? `complaint:${inv.scope.complaintId}`
        : `cluster:${inv.scope.clusterId}`
    if (!visibleNodeIds.has(sId)) continue
    const sRef =
      inv.scope.kind === 'complaint'
        ? complaintMap.get(inv.scope.complaintId)?.complaint.reference ??
          inv.scope.complaintId
        : inv.scope.clusterId
    candidateEdges.push({
      id: `inv:${invId}`,
      source: sId,
      target: tId,
      data: {
        kind: 'references_scope',
        sourceRef: sRef,
        targetRef: invId,
        explanation: `Investigation ${invId} references ${sRef}.`,
      },
    })
  }

  const totalCandidateEdges = candidateEdges.length
  const visibleEdges = candidateEdges.slice(0, GRAPH_LIMITS.maxEdges)

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
    truncated:
      totalCandidateNodes > GRAPH_LIMITS.maxNodes ||
      totalCandidateEdges > GRAPH_LIMITS.maxEdges,
    totalCandidateNodes,
    totalCandidateEdges,
  }
}
