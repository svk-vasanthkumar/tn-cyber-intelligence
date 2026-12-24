
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query
)

from sqlalchemy.orm import Session

from app.core.database import get_db

from app.schemas.indicator import (
    ExtractionResponse,
    IndicatorListResponse
)

from app.services.indicator_service import (
    extract_complaint_indicators,
    get_indicators
)


router = APIRouter(
    prefix="/indicators",
    tags=["Indicators"]
)


@router.post(
    "/extract/{complaint_id}",
    response_model=ExtractionResponse
)
def extract_indicators(
    complaint_id: int,
    db: Session = Depends(get_db)
):

    result = extract_complaint_indicators(
        db,
        complaint_id
    )

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Complaint not found"
        )

    return result


@router.get(
    "/",
    response_model=IndicatorListResponse
)
def list_indicators(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    indicator_type: str | None = Query(default=None),
    complaint_id: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db)
):

    return get_indicators(
        db=db,
        skip=skip,
        limit=limit,
        indicator_type=indicator_type,
        complaint_id=complaint_id
    )
