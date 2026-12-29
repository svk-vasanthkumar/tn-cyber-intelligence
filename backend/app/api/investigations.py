from datetime import datetime
from hashlib import sha256

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.agents.domain import Domain, analyze_domain
from app.agents.extraction_agent import ExtractionAgent
from app.agents.website import Website, inspect_site
from app.core.database import get_db
from app.models import Complaint
from app.models.workflow import Audit, Case, Step
from app.services.evidence import store
from app.services.workflow import run

router = APIRouter(prefix="/investigations", tags=["Investigations"])


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid")
    complaint_id: int = Field(gt=0)
    websites: list[Website] = Field(default_factory=list, max_length=10)
    domains: list[Domain] = Field(default_factory=list, max_length=10)
    request_key: str | None = Field(None, min_length=8, max_length=100)


class Status(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    complaint_id: int
    status: str
    review_status: str
    created_at: datetime
    updated_at: datetime


class Execution(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    name: str
    status: str
    started_at: datetime
    attempts: int
    elapsed_ms: int | None


def find(db: Session, uid: str) -> Case:
    row = db.get(Case, uid)
    if not row:
        raise HTTPException(404, "Investigation not found")
    return row


@router.post("", status_code=202)
def start(
    data: Start, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)
) -> Status:
    complaint = db.get(Complaint, data.complaint_id)
    if not complaint:
        raise HTTPException(404, "Complaint not found")
    fingerprint = sha256(data.model_dump_json().encode()).hexdigest()
    if data.websites or data.domains:
        extracted = ExtractionAgent().extract(complaint.description)
        urls = [i["value"] for i in extracted if i["indicator_type"] == "url"][:50]
        hosts = [
            i["value"]
            for i in extracted
            if i["indicator_type"] in ("domain", "ip_address")
        ][:50]
        for site in data.websites:
            inspect_site(site)
            if site.url not in urls or not site.html:
                raise HTTPException(422, "Snapshot must match an extracted URL")
        for record in data.domains:
            analyze_domain(record)
            if (
                record.host not in hosts
                or len(record.model_dump_json().encode()) > 250000
            ):
                raise HTTPException(
                    422, "Domain fixture must be bounded and match an extracted host"
                )
        if len({s.url for s in data.websites}) != len(data.websites) or len(
            {r.host for r in data.domains}
        ) != len(data.domains):
            raise HTTPException(422, "Duplicate fixture")
    row = Case(
        complaint_id=data.complaint_id,
        request_key=data.request_key,
        created_by=request.state.actor,
        result={"request_digest": fingerprint},
    )
    db.add(row)
    try:
        db.flush()
        for site in data.websites:
            store(db, row.id, "synthetic_html", site.url, site.html.encode())
        for record in data.domains:
            store(
                db,
                row.id,
                "domain_input",
                record.host,
                record.model_dump_json().encode(),
            )
        db.add(Audit(actor=request.state.actor, action="started", target=row.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        row = db.scalar(select(Case).filter_by(request_key=data.request_key))
        if not row or row.result.get("request_digest") != fingerprint:
            raise HTTPException(409, "Request key conflict")
    else:
        tasks.add_task(run, row.id)
    return Status.model_validate(row)


@router.get("/{uid}")
def status(uid: str, db: Session = Depends(get_db)) -> Status:
    return Status.model_validate(find(db, uid))


@router.get("/{uid}/agents")
def agents(uid: str, db: Session = Depends(get_db)) -> list[Execution]:
    find(db, uid)
    return [
        Execution.model_validate(s)
        for s in db.scalars(select(Step).filter_by(case_id=uid).order_by(Step.id))
    ]


@router.get("/{uid}/results")
def results(uid: str, db: Session = Depends(get_db)) -> dict:
    case = find(db, uid)
    if case.status not in ("completed", "partial"):
        raise HTTPException(409, "No completed result")
    return case.result


@router.post("/{uid}/cancel")
def cancel(uid: str, db: Session = Depends(get_db)) -> Status:
    find(db, uid)
    if not db.execute(
        update(Case)
        .where(Case.id == uid, Case.status.in_(["running", "queued"]))
        .values(status="cancelled")
    ).rowcount:
        raise HTTPException(409, "Already ended")
    db.commit()
    return status(uid, db)
