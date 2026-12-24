
from pydantic import BaseModel


class LinkedComplaint(BaseModel):

    complaint_id: int
    complaint_ref: str


class CorrelationItem(BaseModel):

    indicator_type: str
    normalized_value: str
    complaint_count: int
    complaints: list[LinkedComplaint]
    correlation_method: str
    review_status: str


class CorrelationResponse(BaseModel):

    total_correlations: int
    items: list[CorrelationItem]


class ClusterItem(BaseModel):

    cluster_id: str
    complaint_count: int
    complaint_ids: list[int]
    shared_indicator_count: int
    shared_indicators: list[CorrelationItem]
    review_status: str


class ClusterResponse(BaseModel):

    total_clusters: int
    items: list[ClusterItem]


class GraphNode(BaseModel):

    id: str
    label: str
    type: str


class GraphEdge(BaseModel):

    source: str
    target: str
    relationship: str


class GraphResponse(BaseModel):

    total_nodes: int
    total_edges: int
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class BulkExtractionResponse(BaseModel):

    processed_complaints: int
    total_detected: int
    newly_saved: int
    duplicates: int
    remaining_pending: int
