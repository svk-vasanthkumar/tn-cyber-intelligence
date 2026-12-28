import type {
  BackendBulkExtractionResponseDto,
  BackendClusterItemDto,
  BackendClusterResponseDto,
  BackendCorrelationItemDto,
  BackendCorrelationResponseDto,
  BackendGraphResponseDto,
} from '../dto/correlation'
import { defangApiIndicator, encodeApiIndicatorKey } from './indicators'

export interface ApiLinkedComplaint {
  readonly complaintId: number
  readonly complaintRef: string
}

export interface ApiCorrelationItem {
  readonly key: string
  readonly indicatorType: string
  readonly normalizedValue: string
  readonly displayValue: string
  readonly complaintCount: number
  readonly complaints: ApiLinkedComplaint[]
  readonly correlationMethod: string
  readonly reviewStatus: string
}

export interface ApiCorrelationResult {
  readonly totalCorrelations: number
  readonly items: ApiCorrelationItem[]
}

export interface ApiClusterItem {
  readonly clusterId: string
  readonly complaintCount: number
  readonly complaintIds: number[]
  readonly sharedIndicatorCount: number
  readonly sharedIndicators: ApiCorrelationItem[]
  readonly reviewStatus: string
}

export interface ApiClusterResult {
  readonly totalClusters: number
  readonly items: ApiClusterItem[]
}

export interface ApiGraphNode {
  readonly id: string
  readonly label: string
  readonly displayLabel: string
  readonly type: string
  readonly isComplaint: boolean
  readonly complaintId: number | null
  readonly indicatorKey: string | null
}

export interface ApiGraphEdge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly relationship: string
}

export interface ApiGraphSnapshot {
  readonly totalNodes: number
  readonly totalEdges: number
  readonly nodes: ApiGraphNode[]
  readonly edges: ApiGraphEdge[]
}

export interface ApiBulkExtractionResult {
  readonly processedComplaints: number
  readonly totalDetected: number
  readonly newlySaved: number
  readonly duplicates: number
  readonly remainingPending: number
}

export function mapBackendCorrelationItemDto(
  dto: BackendCorrelationItemDto,
): ApiCorrelationItem {
  return {
    key: encodeApiIndicatorKey(dto.indicator_type, dto.normalized_value),
    indicatorType: dto.indicator_type,
    normalizedValue: dto.normalized_value,
    displayValue: defangApiIndicator(dto.normalized_value),
    complaintCount: dto.complaint_count,
    complaints: dto.complaints.map((c) => ({
      complaintId: c.complaint_id,
      complaintRef: c.complaint_ref,
    })),
    correlationMethod: dto.correlation_method,
    reviewStatus: dto.review_status,
  }
}

export function mapBackendCorrelationResponseDto(
  dto: BackendCorrelationResponseDto,
): ApiCorrelationResult {
  return {
    totalCorrelations: dto.total_correlations,
    items: dto.items.map(mapBackendCorrelationItemDto),
  }
}

export function mapBackendClusterItemDto(
  dto: BackendClusterItemDto,
): ApiClusterItem {
  return {
    clusterId: dto.cluster_id,
    complaintCount: dto.complaint_count,
    complaintIds: [...dto.complaint_ids],
    sharedIndicatorCount: dto.shared_indicator_count,
    sharedIndicators: dto.shared_indicators.map(mapBackendCorrelationItemDto),
    reviewStatus: dto.review_status,
  }
}

export function mapBackendClusterResponseDto(
  dto: BackendClusterResponseDto,
): ApiClusterResult {
  return {
    totalClusters: dto.total_clusters,
    items: dto.items.map(mapBackendClusterItemDto),
  }
}

export function mapBackendGraphResponseDto(
  dto: BackendGraphResponseDto,
): ApiGraphSnapshot {
  const nodes: ApiGraphNode[] = dto.nodes.map((node) => {
    const isComplaint = node.type === 'complaint'
    let complaintId: number | null = null
    if (isComplaint && node.id.startsWith('complaint-')) {
      const parsed = Number.parseInt(node.id.slice('complaint-'.length), 10)
      if (Number.isInteger(parsed) && parsed > 0) complaintId = parsed
    }
    return {
      id: node.id,
      label: node.label,
      displayLabel: isComplaint ? node.label : defangApiIndicator(node.label),
      type: node.type,
      isComplaint,
      complaintId,
      indicatorKey: isComplaint
        ? null
        : encodeApiIndicatorKey(node.type, node.label),
    }
  })

  const edges: ApiGraphEdge[] = dto.edges.map((edge, idx) => ({
    id: `${edge.source}->${edge.target}:${idx}`,
    source: edge.source,
    target: edge.target,
    relationship: edge.relationship,
  }))

  return {
    totalNodes: dto.total_nodes,
    totalEdges: dto.total_edges,
    nodes,
    edges,
  }
}

export function mapBackendBulkExtractionResponseDto(
  dto: BackendBulkExtractionResponseDto,
): ApiBulkExtractionResult {
  return {
    processedComplaints: dto.processed_complaints,
    totalDetected: dto.total_detected,
    newlySaved: dto.newly_saved,
    duplicates: dto.duplicates,
    remainingPending: dto.remaining_pending,
  }
}
