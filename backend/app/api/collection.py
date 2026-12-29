"""Authorised, resource-limited website and domain collection APIs."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.agents.payment import Payment, analyze_payment
from app.core.database import get_db
from app.models.intelligence import CollectionJob
from app.models.workflow import Audit, Case
from app.services.collector import cancel_job, collect_website, create_job
from app.services.domain_intel import collect_domain_intelligence
from app.services.evidence import preserve_collected_evidence
from app.services.website_intel import create_or_update_website_intel

router = APIRouter(prefix="/collection", tags=["Collection"])


class WebsiteCollectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=1, max_length=4096)
    case_id: str | None = Field(default=None, max_length=64)
    use_cache: bool = True


class DomainCollectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    host: str = Field(min_length=1, max_length=253)
    use_cache: bool = True


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    kind: str
    target: str
    case_id: str | None
    status: str
    result: dict
    error: str | None
    created_by: str | None
    created_at: datetime
    updated_at: datetime


@router.post("/website")
def collect_site(
    data: WebsiteCollectRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    if data.case_id is not None:
        case = db.get(Case, data.case_id)
        if not case:
            raise HTTPException(404, "Investigation not found")
        if case.review_status != "pending":
            raise HTTPException(409, "Evidence locked")

    job = create_job(
        db, kind="website", target=data.url, actor=request.state.actor, case_id=data.case_id
    )
    job.status = "running"
    db.commit()

    result = collect_website(data.url, db=db, use_cache=data.use_cache)
    evidence_ids: list[str] = []
    if data.case_id and result.get("status") == "collected":
        pay_summary = analyze_payment(
            Payment(
                text=result.get("visible_text", "")[:50000],
                site_url=result.get("final_url") or data.url,
                html=(result.get("html") or "")[:250000] or None,
            )
        ).model_dump(mode="json")
        if db.execute(
            update(Case)
            .where(Case.id == data.case_id, Case.review_status == "pending")
            .values(review_status="pending")
        ).rowcount:
            evidence_ids = preserve_collected_evidence(
                db,
                data.case_id,
                result,
                payment_summary=pay_summary,
                source_refs=[result.get("source", "controlled_collector")],
            )
            result["payment_analysis"] = pay_summary
            wi = create_or_update_website_intel(
                db,
                complaint_id=case.complaint_id,
                original_url=data.url,
                final_url=result.get("final_url"),
                case_id=data.case_id,
                website_title=result.get("title") or "",
                website_text=result.get("visible_text") or "",
                website_flags=result.get("flags") or [],
                payment_result=pay_summary,
                redirect_count=len(result.get("redirect_chain") or []),
                evidence_ids=evidence_ids,
            )
            result["website_intel_id"] = wi.id

    result.pop("_binary_evidence", None)
    result["preserved_evidence_ids"] = evidence_ids
    job.status = "completed" if result["status"] in ("collected", "disabled") else "failed"
    job.result = {k: v for k, v in result.items() if k != "html"}
    job.error = result.get("failure_reason") if job.status == "failed" else None
    db.add(Audit(actor=request.state.actor, action="collect_website", target=job.id))
    db.commit()
    return {"job_id": job.id, **result}


@router.post("/domain")
def collect_domain(
    data: DomainCollectRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    try:
        result = collect_domain_intelligence(
            data.host, db=db, use_cache=data.use_cache
        )
    except (ValueError, HTTPException):
        raise HTTPException(422, "Invalid domain host") from None
    db.add(Audit(actor=request.state.actor, action="collect_domain", target=data.host))
    db.commit()
    return result


@router.get("/jobs")
def list_jobs(
    status: Literal["queued", "running", "completed", "failed", "cancelled"] | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict:
    filters = [CollectionJob.status == status] if status else []
    total = db.scalar(select(func.count()).select_from(CollectionJob).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(CollectionJob)
            .where(*filters)
            .order_by(CollectionJob.created_at.desc(), CollectionJob.id)
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [JobOut.model_validate(r).model_dump(mode="json") for r in rows],
    }


@router.get("/jobs/{job_id}")
def job_status(job_id: str, db: Session = Depends(get_db)) -> JobOut:
    row = db.get(CollectionJob, job_id)
    if not row:
        raise HTTPException(404, "Collection job not found")
    return JobOut.model_validate(row)


@router.post("/jobs/{job_id}/cancel")
def job_cancel(job_id: str, db: Session = Depends(get_db)) -> JobOut:
    row = cancel_job(db, job_id)
    if not row:
        raise HTTPException(404, "Collection job not found")
    return JobOut.model_validate(row)
