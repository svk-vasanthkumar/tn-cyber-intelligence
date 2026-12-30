
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.models.complaint import Complaint
from app.schemas.complaint import ComplaintCreate


class DuplicateComplaintError(Exception):
    pass


def create_complaint(
    db: Session,
    data: ComplaintCreate
):
    complaint = Complaint(
        **data.model_dump()
    )

    db.add(complaint)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()

        existing = db.scalar(
            select(Complaint).where(
                Complaint.complaint_ref == data.complaint_ref
            )
        )

        if existing:
            raise DuplicateComplaintError(
                "Complaint reference already exists"
            )

        raise

    db.refresh(complaint)

    return complaint


def get_complaints(
    db: Session,
    skip: int = 0,
    limit: int = 100,
    q: str | None = None,
):
    filters = []
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            or_(
                func.lower(Complaint.complaint_ref).like(pattern),
                func.lower(func.coalesce(Complaint.category, "")).like(pattern),
                func.lower(func.coalesce(Complaint.source, "")).like(pattern),
                func.lower(Complaint.description).like(pattern),
            )
        )

    total = db.scalar(
        select(func.count()).select_from(Complaint).where(*filters)
    )

    complaints = db.scalars(
        select(Complaint)
        .where(*filters)
        .order_by(Complaint.id.desc())
        .offset(skip)
        .limit(limit)
    ).all()

    return {
        "total": total,
        "items": complaints
    }


def get_complaint(
    db: Session,
    complaint_id: int
):
    return db.get(Complaint, complaint_id)
