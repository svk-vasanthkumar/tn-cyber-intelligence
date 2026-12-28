from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.artifacts import Metadata, audit
from app.api.investigations import Execution, agents, find
from app.core.database import get_db
from app.models.workflow import Review, now
from app.services.evidence import manifest
from app.services.reports import pdf

router = APIRouter(prefix="/investigations", tags=["Reports"])


class Export(BaseModel):
    id: str
    classification: str
    generated_utc: str
    status: str
    summary: str
    observed_submission: dict
    extracted_indicators: list
    linked_groups: list
    offline_analysis: dict
    automated_suggestions: dict
    priority: dict
    unknown: list
    evidence: list[Metadata]
    executions: list[Execution]
    officer_review: dict | None


def build(db: Session, uid: str) -> Export:
    case = find(db, uid)
    if case.status not in ("completed", "partial"):
        raise HTTPException(409, "Report unavailable")
    r = case.result
    review = db.scalar(select(Review).filter_by(case_id=uid))
    return Export(
        id=uid,
        classification="officer-reviewed" if review else "preliminary",
        status=case.status,
        generated_utc=now().isoformat(),
        summary=r.get("report", "Summary unavailable"),
        observed_submission=r.get("complaint", {}),
        extracted_indicators=r.get("indicators", []),
        linked_groups=r.get("correlation", []),
        offline_analysis={k: r[k] for k in ("website", "domain", "payment") if k in r},
        automated_suggestions=r.get("context", {}),
        priority=r.get("risk", {}),
        unknown=r.get("risk", {}).get("missing", []) + r.get("failed_agents", []),
        evidence=[Metadata.model_validate(x) for x in manifest(db, uid)],
        executions=agents(uid, db),
        officer_review={
            "reviewer": review.actor,
            "decision": review.decision,
            "comment": review.comment,
            "verified_findings": review.findings,
            "timestamp": review.created_at,
        }
        if review
        else None,
    )


@router.get("/{uid}/report")
def report(uid: str, request: Request, db: Session = Depends(get_db)) -> Export:
    result = build(db, uid)
    audit(db, request, "json_report", uid)
    return result


@router.get(
    "/{uid}/report.pdf",
    responses={200: {"content": {"application/pdf": {}}}},
    response_class=Response,
)
def document(uid: str, request: Request, db: Session = Depends(get_db)) -> Response:
    data = pdf(jsonable_encoder(build(db, uid)))
    audit(db, request, "pdf_report", uid)
    return Response(
        data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{uid}.pdf"',
            "X-Content-Type-Options": "nosniff",
        },
    )
