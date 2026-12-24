
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.indicator import Indicator

from app.agents.extraction_agent import ExtractionAgent


agent = ExtractionAgent()


def extract_complaint_indicators(
    db: Session,
    complaint_id: int
):

    complaint = db.get(Complaint, complaint_id)

    if complaint is None:
        return None

    extracted = agent.extract(
        complaint.description
    )

    existing = db.scalars(
        select(Indicator).where(
            Indicator.complaint_id == complaint_id
        )
    ).all()

    existing_keys = {
        (
            item.indicator_type,
            item.normalized_value
        )
        for item in existing
    }

    newly_saved = 0
    duplicates = 0

    try:
        for item in extracted:

            key = (
                item["indicator_type"],
                item["normalized_value"]
            )

            if key in existing_keys:
                duplicates += 1
                continue

            from sqlalchemy.dialects.sqlite import insert
            statement=insert(Indicator).values(complaint_id=complaint_id,**item).on_conflict_do_nothing(index_elements=["complaint_id","indicator_type","normalized_value"])
            if not db.execute(statement).rowcount:
                duplicates+=1
                continue

            existing_keys.add(key)
            newly_saved += 1

        complaint.status = "extracted"

        db.commit()

    except Exception:
        db.rollback()
        raise

    indicators = db.scalars(
        select(Indicator)
        .where(
            Indicator.complaint_id == complaint_id
        )
        .order_by(Indicator.id)
    ).all()

    return {
        "complaint_id": complaint.id,
        "complaint_ref": complaint.complaint_ref,
        "total_detected": len(extracted),
        "newly_saved": newly_saved,
        "duplicates": duplicates,
        "indicators": indicators
    }


def get_indicators(
    db: Session,
    skip: int = 0,
    limit: int = 100,
    indicator_type: str | None = None,
    complaint_id: int | None = None
):

    filters = []

    if indicator_type:
        filters.append(
            Indicator.indicator_type == indicator_type
        )

    if complaint_id is not None:
        filters.append(
            Indicator.complaint_id == complaint_id
        )

    total = db.scalar(
        select(func.count())
        .select_from(Indicator)
        .where(*filters)
    )

    indicators = db.scalars(
        select(Indicator)
        .where(*filters)
        .order_by(Indicator.id.desc())
        .offset(skip)
        .limit(limit)
    ).all()

    return {
        "total": total,
        "items": indicators
    }
