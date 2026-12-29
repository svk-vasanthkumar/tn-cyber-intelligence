from sqlalchemy import func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.agents.extraction_agent import ExtractionAgent
from app.models.complaint import Complaint
from app.models.indicator import Indicator

agent = ExtractionAgent()


def extract_complaint_indicators(db: Session, complaint_id: int):

    complaint = db.get(Complaint, complaint_id)

    if complaint is None:
        return None

    extracted = agent.extract(complaint.description)

    existing_keys = set(
        db.execute(
            select(Indicator.indicator_type, Indicator.normalized_value).where(
                Indicator.complaint_id == complaint_id
            )
        ).all()
    )

    to_insert = []
    duplicates = 0

    for item in extracted:
        key = (item["indicator_type"], item["normalized_value"])

        if key in existing_keys:
            duplicates += 1
            continue

        existing_keys.add(key)
        to_insert.append({"complaint_id": complaint_id, **item})

    newly_saved = 0

    try:
        if to_insert:
            for start in range(0, len(to_insert), 100):
                chunk = to_insert[start : start + 100]
                statement = (
                    insert(Indicator)
                    .values(chunk)
                    .on_conflict_do_nothing(
                        index_elements=[
                            "complaint_id",
                            "indicator_type",
                            "normalized_value",
                        ]
                    )
                )
                inserted = db.execute(statement).rowcount or 0
                newly_saved += max(0, inserted)
            duplicates += len(to_insert) - newly_saved

        complaint.status = "extracted"

        db.commit()

    except Exception:
        db.rollback()
        raise

    indicators = db.scalars(
        select(Indicator)
        .where(Indicator.complaint_id == complaint_id)
        .order_by(Indicator.id)
    ).all()

    return {
        "complaint_id": complaint.id,
        "complaint_ref": complaint.complaint_ref,
        "total_detected": len(extracted),
        "newly_saved": newly_saved,
        "duplicates": duplicates,
        "indicators": indicators,
    }


def get_indicators(
    db: Session,
    skip: int = 0,
    limit: int = 100,
    indicator_type: str | None = None,
    complaint_id: int | None = None,
):

    filters = []

    if indicator_type:
        filters.append(Indicator.indicator_type == indicator_type)

    if complaint_id is not None:
        filters.append(Indicator.complaint_id == complaint_id)

    total = db.scalar(select(func.count()).select_from(Indicator).where(*filters))

    indicators = db.scalars(
        select(Indicator)
        .where(*filters)
        .order_by(Indicator.id.desc())
        .offset(skip)
        .limit(limit)
    ).all()

    return {"total": total, "items": indicators}
