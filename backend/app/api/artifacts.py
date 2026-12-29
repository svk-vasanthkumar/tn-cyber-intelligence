from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.investigations import find
from app.core.database import get_db
from app.models.workflow import Artifact, Audit
from app.services.evidence import intact, manifest, store

router = APIRouter(tags=["Evidence"])


class Metadata(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    case_id: str
    kind: str
    source: str
    size: int
    digest: str
    created_at: datetime


class Upload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["synthetic_html", "authorized_screenshot", "json"]
    source: str = Field(min_length=1, max_length=250)
    content_base64: str = Field(max_length=5600000)


def audit(db: Session, request: Request, action: str, uid: str) -> None:
    db.add(Audit(actor=request.state.actor, action=action, target=uid))
    db.commit()


@router.get("/investigations/{uid}/evidence")
def listing(
    uid: str, request: Request, db: Session = Depends(get_db)
) -> list[Metadata]:
    find(db, uid)
    rows = [Metadata.model_validate(r) for r in manifest(db, uid)]
    audit(db, request, "manifest", uid)
    return rows


@router.post("/investigations/{uid}/evidence", status_code=201)
def upload(
    uid: str, data: Upload, request: Request, db: Session = Depends(get_db)
) -> Metadata:
    import base64
    import json

    from sqlalchemy import update

    from app.models.workflow import Case

    find(db, uid)
    if not db.execute(
        update(Case)
        .where(
            Case.id == uid,
            Case.review_status == "pending",
            Case.status.in_(["completed", "partial"]),
        )
        .values(review_status="pending")
    ).rowcount:
        raise HTTPException(409, "Evidence locked")
    try:
        raw = base64.b64decode(data.content_base64, validate=True)
        if data.kind == "json":
            json.loads(raw)
        if data.kind == "synthetic_html":
            raw.decode()
        if data.kind == "authorized_screenshot" and not raw.startswith(
            (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")
        ):
            raise ValueError
        item = store(db, uid, data.kind, data.source, raw)
    except (ValueError, RecursionError):
        db.rollback()
        raise HTTPException(422, "Invalid evidence") from None
    result = Metadata.model_validate(item)
    audit(db, request, "evidence_added", item.id)
    return result


def read(db: Session, eid: str, request: Request, action: str) -> tuple[bytes, bool]:
    import re

    if not re.fullmatch("[0-9a-f]{32}", eid):
        raise HTTPException(404, "Evidence not found")
    row = db.get(Artifact, eid)
    if not row:
        raise HTTPException(404, "Evidence not found")
    content = row.content
    ok = intact(row)
    audit(db, request, action if ok else "integrity_failure", eid)
    return content, ok


@router.get("/evidence/{eid}/verify")
def verify(
    eid: str, request: Request, db: Session = Depends(get_db)
) -> dict[str, bool]:
    return {"intact": read(db, eid, request, "verified")[1]}


@router.get("/evidence/{eid}/download")
def download(eid: str, request: Request, db: Session = Depends(get_db)) -> Response:
    content, ok = read(db, eid, request, "download")
    if not ok:
        raise HTTPException(409, "Integrity check failed")
    return Response(
        content,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{eid}.bin"',
            "X-Content-Type-Options": "nosniff",
        },
    )
