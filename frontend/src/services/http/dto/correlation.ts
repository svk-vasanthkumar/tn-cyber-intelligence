import { ApiError } from '../errors'

export interface BackendLinkedComplaintDto {
  complaint_id: number
  complaint_ref: string
}

export interface BackendCorrelationItemDto {
  indicator_type: string
  normalized_value: string
  complaint_count: number
  complaints: BackendLinkedComplaintDto[]
  correlation_method: string
  review_status: string
}

export interface BackendCorrelationResponseDto {
  total_correlations: number
  items: BackendCorrelationItemDto[]
}

export interface BackendClusterItemDto {
  cluster_id: string
  complaint_count: number
  complaint_ids: number[]
  shared_indicator_count: number
  shared_indicators: BackendCorrelationItemDto[]
  review_status: string
}

export interface BackendClusterResponseDto {
  total_clusters: number
  items: BackendClusterItemDto[]
}

export interface BackendGraphNodeDto {
  id: string
  label: string
  type: string
}

export interface BackendGraphEdgeDto {
  source: string
  target: string
  relationship: string
}

export interface BackendGraphResponseDto {
  total_nodes: number
  total_edges: number
  nodes: BackendGraphNodeDto[]
  edges: BackendGraphEdgeDto[]
}

export interface BackendBulkExtractionResponseDto {
  processed_complaints: number
  total_detected: number
  newly_saved: number
  duplicates: number
  remaining_pending: number
}

function invalidResponse(message: string): never {
  throw new ApiError('invalid_response', 502, 'internal', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

function validateLinkedComplaint(raw: unknown): BackendLinkedComplaintDto {
  if (!isRecord(raw)) invalidResponse('Linked complaint must be an object.')
  if (!isPositiveInt(raw.complaint_id)) invalidResponse('Linked complaint_id must be a positive integer.')
  if (typeof raw.complaint_ref !== 'string' || !raw.complaint_ref.trim()) {
    invalidResponse('Linked complaint_ref must be a non-empty string.')
  }
  return { complaint_id: raw.complaint_id, complaint_ref: raw.complaint_ref }
}

export function validateBackendCorrelationItemDto(raw: unknown): BackendCorrelationItemDto {
  if (!isRecord(raw)) invalidResponse('Correlation item must be an object.')
  if (typeof raw.indicator_type !== 'string' || !raw.indicator_type.trim()) {
    invalidResponse('Correlation indicator_type must be a non-empty string.')
  }
  if (typeof raw.normalized_value !== 'string') {
    invalidResponse('Correlation normalized_value must be a string.')
  }
  if (!isNonNegativeInt(raw.complaint_count)) {
    invalidResponse('Correlation complaint_count must be a non-negative integer.')
  }
  if (!Array.isArray(raw.complaints)) invalidResponse('Correlation complaints must be an array.')
  if (typeof raw.correlation_method !== 'string') {
    invalidResponse('Correlation method must be a string.')
  }
  if (typeof raw.review_status !== 'string') {
    invalidResponse('Correlation review_status must be a string.')
  }
  return {
    indicator_type: raw.indicator_type,
    normalized_value: raw.normalized_value,
    complaint_count: raw.complaint_count,
    complaints: raw.complaints.map(validateLinkedComplaint),
    correlation_method: raw.correlation_method,
    review_status: raw.review_status,
  }
}

export function validateBackendCorrelationResponseDto(raw: unknown): BackendCorrelationResponseDto {
  if (!isRecord(raw)) invalidResponse('Correlation response must be an object.')
  if (!isNonNegativeInt(raw.total_correlations)) invalidResponse('total_correlations must be a non-negative integer.')
  if (!Array.isArray(raw.items)) invalidResponse('Correlation items must be an array.')
  return {
    total_correlations: raw.total_correlations,
    items: raw.items.map(validateBackendCorrelationItemDto),
  }
}

export function validateBackendClusterItemDto(raw: unknown): BackendClusterItemDto {
  if (!isRecord(raw)) invalidResponse('Cluster item must be an object.')
  if (typeof raw.cluster_id !== 'string' || !raw.cluster_id.trim()) {
    invalidResponse('Cluster id must be a non-empty string.')
  }
  if (!isNonNegativeInt(raw.complaint_count)) invalidResponse('Cluster complaint_count must be a non-negative integer.')
  if (!Array.isArray(raw.complaint_ids) || !raw.complaint_ids.every(isPositiveInt)) {
    invalidResponse('Cluster complaint_ids must be an array of positive integers.')
  }
  if (!isNonNegativeInt(raw.shared_indicator_count)) {
    invalidResponse('Cluster shared_indicator_count must be a non-negative integer.')
  }
  if (!Array.isArray(raw.shared_indicators)) invalidResponse('Cluster shared_indicators must be an array.')
  if (typeof raw.review_status !== 'string') invalidResponse('Cluster review_status must be a string.')
  return {
    cluster_id: raw.cluster_id,
    complaint_count: raw.complaint_count,
    complaint_ids: raw.complaint_ids as number[],
    shared_indicator_count: raw.shared_indicator_count,
    shared_indicators: raw.shared_indicators.map(validateBackendCorrelationItemDto),
    review_status: raw.review_status,
  }
}

export function validateBackendClusterResponseDto(raw: unknown): BackendClusterResponseDto {
  if (!isRecord(raw)) invalidResponse('Cluster response must be an object.')
  if (!isNonNegativeInt(raw.total_clusters)) invalidResponse('total_clusters must be a non-negative integer.')
  if (!Array.isArray(raw.items)) invalidResponse('Cluster items must be an array.')
  return {
    total_clusters: raw.total_clusters,
    items: raw.items.map(validateBackendClusterItemDto),
  }
}

export function validateBackendGraphResponseDto(raw: unknown): BackendGraphResponseDto {
  if (!isRecord(raw)) invalidResponse('Graph response must be an object.')
  if (!isNonNegativeInt(raw.total_nodes)) invalidResponse('total_nodes must be a non-negative integer.')
  if (!isNonNegativeInt(raw.total_edges)) invalidResponse('total_edges must be a non-negative integer.')
  if (!Array.isArray(raw.nodes)) invalidResponse('Graph nodes must be an array.')
  if (!Array.isArray(raw.edges)) invalidResponse('Graph edges must be an array.')
  const nodes: BackendGraphNodeDto[] = raw.nodes.map((node) => {
    if (!isRecord(node)) invalidResponse('Graph node must be an object.')
    if (typeof node.id !== 'string' || !node.id.trim()) invalidResponse('Graph node id is invalid.')
    if (typeof node.label !== 'string') invalidResponse('Graph node label must be a string.')
    if (typeof node.type !== 'string' || !node.type.trim()) invalidResponse('Graph node type is invalid.')
    return { id: node.id, label: node.label, type: node.type }
  })
  const edges: BackendGraphEdgeDto[] = raw.edges.map((edge) => {
    if (!isRecord(edge)) invalidResponse('Graph edge must be an object.')
    if (typeof edge.source !== 'string' || !edge.source.trim()) invalidResponse('Graph edge source is invalid.')
    if (typeof edge.target !== 'string' || !edge.target.trim()) invalidResponse('Graph edge target is invalid.')
    if (typeof edge.relationship !== 'string' || !edge.relationship.trim()) {
      invalidResponse('Graph edge relationship is invalid.')
    }
    return { source: edge.source, target: edge.target, relationship: edge.relationship }
  })
  return {
    total_nodes: raw.total_nodes,
    total_edges: raw.total_edges,
    nodes,
    edges,
  }
}

export function validateBackendBulkExtractionResponseDto(
  raw: unknown,
): BackendBulkExtractionResponseDto {
  if (!isRecord(raw)) invalidResponse('Bulk extraction response must be an object.')
  if (!isNonNegativeInt(raw.processed_complaints)) {
    invalidResponse('processed_complaints must be a non-negative integer.')
  }
  if (!isNonNegativeInt(raw.total_detected)) invalidResponse('total_detected must be a non-negative integer.')
  if (!isNonNegativeInt(raw.newly_saved)) invalidResponse('newly_saved must be a non-negative integer.')
  if (!isNonNegativeInt(raw.duplicates)) invalidResponse('duplicates must be a non-negative integer.')
  if (!isNonNegativeInt(raw.remaining_pending)) invalidResponse('remaining_pending must be a non-negative integer.')
  return {
    processed_complaints: raw.processed_complaints,
    total_detected: raw.total_detected,
    newly_saved: raw.newly_saved,
    duplicates: raw.duplicates,
    remaining_pending: raw.remaining_pending,
  }
}
