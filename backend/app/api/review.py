from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.investigations import find
from app.core.database import get_db
from app.core.security import access
from app.models.processing import ReviewAction
from app.models.workflow import Audit, Case, Review
from app.services.evidence import intact, manifest

router = APIRouter(tags=["Officer review"])


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    decision: Literal["approved", "returned"]
    comment: str = Field(min_length=3, max_length=2000)
    findings: str | None = Field(None, max_length=4000)


class Verdict(Decision):
    model_config = ConfigDict(from_attributes=True)
    actor: str
    case_id: str
    created_at: datetime


@router.post("/investigations/{uid}/review")
@access("reviewer")
def review(
    uid: str, data: Decision, request: Request, db: Session = Depends(get_db)
) -> Verdict:
    case = find(db, uid)
    if case.created_by and case.created_by == request.state.actor:
        db.add(Audit(actor=request.state.actor, action="self_review_denied", target=uid))
        db.commit()
        raise HTTPException(403, "Independent reviewer required")
    changed = db.execute(
        update(Case)
        .where(
            Case.id == uid,
            Case.review_status == "pending",
            Case.status.in_(["completed", "partial"]),
        )
        .values(review_status=data.decision)
    )
    if not changed.rowcount:
        raise HTTPException(409, "Investigation is not awaiting review")
    if data.decision == "approved":
        files = manifest(db, uid)
        expected = set(case.result.get("evidence", [])) | set(
            case.result.get("input_evidence", [])
        )
        all_intact = True
        for f in files:
            ok = intact(f)
            db.expire(f, ["content"])
            if not ok:
                all_intact = False
                break
        if (
            not case.result.get("evidence")
            or not expected.issubset({f.id for f in files})
            or not all_intact
        ):
            db.rollback()
            db.add(
                Audit(
                    actor=request.state.actor,
                    action="approval_integrity_failure",
                    target=uid,
                )
            )
            db.commit()
            raise HTTPException(409, "Complete and intact evidence required")
    item = Review(case_id=uid, actor=request.state.actor, **data.model_dump())
    db.add_all(
        [
            item,
            ReviewAction(
                case_id=uid,
                actor=request.state.actor,
                decision=data.decision,
                remarks=data.comment,
                enforcement_approved=False,
            ),
            Audit(actor=request.state.actor, action=data.decision, target=uid),
        ]
    )
    db.commit()
    return Verdict.model_validate(item)


class Event(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    actor: str
    action: str
    target: str
    created_at: datetime


@router.get("/audit")
@access()
def audit_list(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[Event]:
    return [
        Event.model_validate(row)
        for row in db.scalars(
            select(Audit).order_by(Audit.id.desc()).offset(skip).limit(limit)
        )
    ]
