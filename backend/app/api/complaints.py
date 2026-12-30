
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    status
)

from sqlalchemy.orm import Session

from app.core.database import get_db

from app.schemas.complaint import (
    ComplaintCreate,
    ComplaintResponse,
    ComplaintListResponse
)

from app.services.complaint_service import (
    create_complaint,
    get_complaints,
    get_complaint,
    DuplicateComplaintError
)


router = APIRouter(
    prefix="/complaints",
    tags=["Complaints"]
)


@router.post(
    "/",
    response_model=ComplaintResponse,
    status_code=status.HTTP_201_CREATED
)
def add_complaint(
    data: ComplaintCreate,
    db: Session = Depends(get_db)
):
    try:
        return create_complaint(db, data)

    except DuplicateComplaintError as exc:
        raise HTTPException(
            status_code=409,
            detail=str(exc)
        ) from exc


@router.get(
    "/",
    response_model=ComplaintListResponse
)
def list_complaints(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    q: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db)
):
    return get_complaints(db, skip, limit, q=q)


@router.get(
    "/{complaint_id}",
    response_model=ComplaintResponse
)
def complaint_details(
    complaint_id: int,
    db: Session = Depends(get_db)
):
    complaint = get_complaint(db, complaint_id)

    if complaint is None:
        raise HTTPException(
            status_code=404,
            detail="Complaint not found"
        )

    return complaint
