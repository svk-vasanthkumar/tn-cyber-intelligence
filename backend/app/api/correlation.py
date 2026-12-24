
from fastapi import (
    APIRouter,
    Depends,
    Query
)

from sqlalchemy.orm import Session

from app.core.database import get_db

from app.schemas.correlation import (
    CorrelationResponse,
    ClusterResponse,
    GraphResponse,
    BulkExtractionResponse
)

from app.services.correlation_service import (
    extract_pending_complaints,
    get_correlations,
    get_clusters,
    get_relationship_graph
)


router = APIRouter(
    prefix="/correlation",
    tags=["Correlation Intelligence"]
)


@router.post(
    "/extract-pending",
    response_model=BulkExtractionResponse
)
def extract_pending(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db)
):

    return extract_pending_complaints(
        db,
        limit
    )


@router.get(
    "/shared-indicators",
    response_model=CorrelationResponse
)
def shared_indicators(
    min_complaints: int = Query(default=2, ge=2),
    indicator_type: str | None = Query(default=None),
    db: Session = Depends(get_db)
):

    results = get_correlations(
        db,
        min_complaints,
        indicator_type
    )

    return {
        "total_correlations": len(results),
        "items": results
    }


@router.get(
    "/clusters",
    response_model=ClusterResponse
)
def complaint_clusters(
    min_complaints: int = Query(default=2, ge=2),
    db: Session = Depends(get_db)
):

    return get_clusters(
        db,
        min_complaints
    )


@router.get(
    "/graph",
    response_model=GraphResponse
)
def relationship_graph(
    min_complaints: int = Query(default=2, ge=2),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db)
):

    return get_relationship_graph(
        db,
        min_complaints,
        limit
    )
