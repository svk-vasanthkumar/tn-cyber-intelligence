from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.context import Health, health
from app.api.investigations import Status
from app.core.database import get_db
from app.models import Complaint, Indicator
from app.models.workflow import Artifact, Assessment, Case, Step

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


class Stats(BaseModel):
    total_complaints: int
    pending: int
    processed: int
    total_indicators: int
    indicator_types: dict[str, int]
    investigations: dict[str, int]
    active: int
    completed: int
    failed: int
    review_queue: int
    risk_levels: dict[str, int]
    agents: dict[str, int]
    evidence_types: dict[str, int]
    evidence_bytes: int
    categories: dict[str, int]
    complaint_trend: dict[str, int]
    investigation_trend: dict[str, int]
    database: str
    ollama: Health


def statistics(db: Session, since: date | None) -> Stats:
    def group(field, when) -> dict[str, int]:
        query = select(field, func.count()).group_by(field).order_by(field)
        if since:
            query = query.where(when >= since)
        return {k or "Unspecified": n for k, n in db.execute(query)}

    complaints = group(Complaint.status, Complaint.created_at)
    cases = group(Case.status, Case.created_at)
    indicators = group(Indicator.indicator_type, Indicator.created_at)
    size = select(func.sum(Artifact.size))
    waiting = (
        select(func.count())
        .select_from(Case)
        .where(
            Case.status.in_(["completed", "partial"]), Case.review_status == "pending"
        )
    )
    if since:
        size = size.where(Artifact.created_at >= since)
        waiting = waiting.where(Case.created_at >= since)
    return Stats(
        total_complaints=sum(complaints.values()),
        pending=complaints.get("pending", 0),
        processed=complaints.get("extracted", 0),
        total_indicators=sum(indicators.values()),
        indicator_types=indicators,
        investigations=cases,
        active=cases.get("running", 0) + cases.get("queued", 0),
        completed=cases.get("completed", 0),
        failed=cases.get("failed", 0),
        review_queue=db.scalar(waiting),
        risk_levels=group(Assessment.level, Assessment.created_at),
        agents=group(Step.status, Step.started_at),
        evidence_types=group(Artifact.kind, Artifact.created_at),
        evidence_bytes=db.scalar(size) or 0,
        categories=group(Complaint.category, Complaint.created_at),
        complaint_trend=group(func.date(Complaint.created_at), Complaint.created_at),
        investigation_trend=group(func.date(Case.created_at), Case.created_at),
        database="connected",
        ollama=health(),
    )


@router.get("")
def dashboard(since: date | None = None, db: Session = Depends(get_db)) -> Stats:
    return statistics(db, since)


class Page(BaseModel):
    total: int
    items: list[Status]


@router.get("/investigations")
def recent(
    status: Literal["queued", "running", "completed", "partial", "failed", "cancelled"]
    | None = None,
    review_queue: bool = False,
    order: Literal["asc", "desc"] = "desc",
    complaint_id: int | None = Query(None, gt=0),
    skip: int = Query(0, ge=0),
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> Page:
    criteria = []
    if status:
        criteria.append(Case.status == status)
    if complaint_id:
        criteria.append(Case.complaint_id == complaint_id)
    if review_queue:
        criteria.extend(
            [Case.review_status == "pending", Case.status.in_(["partial", "completed"])]
        )
    count = db.scalar(select(func.count()).select_from(Case).where(*criteria))
    query = (
        select(Case)
        .where(*criteria)
        .order_by(
            Case.created_at.desc() if order == "desc" else Case.created_at, Case.id
        )
        .offset(skip)
        .limit(limit)
    )
    return Page(
        total=count, items=[Status.model_validate(c) for c in db.scalars(query)]
    )
