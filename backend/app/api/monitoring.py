"""Periodic monitoring APIs (Requirement B(p))."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.processing import MonitoringAlert, MonitoringSnapshot, MonitoringTarget
from app.models.workflow import Audit
from app.services.monitoring import (
    cancel_monitoring_target,
    export_alerts,
    run_monitoring_check,
)

router = APIRouter(prefix="/monitoring", tags=["Monitoring"])


class MonitorTargetIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target: str = Field(min_length=1, max_length=512)
    target_type: Literal["url", "domain"]
    interval_seconds: int = Field(default=3600, ge=60, le=604800)
    enabled: bool = False


class MonitorTargetPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    interval_seconds: int | None = Field(default=None, ge=60, le=604800)
    enabled: bool | None = None


class MonitorTargetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    target: str
    target_type: str
    interval_seconds: int
    enabled: bool
    running: bool
    last_status: str
    last_run_at: datetime | None
    next_run_at: datetime | None
    created_at: datetime


@router.post("/targets", status_code=201)
def create_target(
    data: MonitorTargetIn, request: Request, db: Session = Depends(get_db)
) -> MonitorTargetOut:
    row = MonitoringTarget(
        target=data.target.strip().lower(),
        target_type=data.target_type,
        interval_seconds=data.interval_seconds,
        enabled=data.enabled,
        created_by=request.state.actor,
    )
    db.add(row)
    try:
        db.add(Audit(actor=request.state.actor, action="monitor_created", target=row.target[:100]))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Monitoring target already exists") from None
    db.refresh(row)
    return MonitorTargetOut.model_validate(row)


@router.get("/targets")
def list_targets(
    enabled: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    filters = [MonitoringTarget.enabled == enabled] if enabled is not None else []
    total = db.scalar(select(func.count()).select_from(MonitoringTarget).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(MonitoringTarget)
            .where(*filters)
            .order_by(MonitoringTarget.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [MonitorTargetOut.model_validate(r).model_dump(mode="json") for r in rows],
    }


@router.patch("/targets/{tid}")
def update_target(
    tid: str, data: MonitorTargetPatch, request: Request, db: Session = Depends(get_db)
) -> MonitorTargetOut:
    row = db.get(MonitoringTarget, tid)
    if not row:
        raise HTTPException(404, "Monitoring target not found")
    if data.interval_seconds is not None:
        row.interval_seconds = data.interval_seconds
    if data.enabled is not None:
        row.enabled = data.enabled
    db.add(Audit(actor=request.state.actor, action="monitor_updated", target=tid))
    db.commit()
    db.refresh(row)
    return MonitorTargetOut.model_validate(row)


@router.post("/targets/{tid}/run")
def run_target(tid: str, request: Request, db: Session = Depends(get_db)) -> dict:
    try:
        out = run_monitoring_check(db, tid)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    db.add(Audit(actor=request.state.actor, action="monitor_run", target=tid))
    db.commit()
    return out


@router.post("/targets/{tid}/cancel")
def cancel_target(tid: str, request: Request, db: Session = Depends(get_db)) -> MonitorTargetOut:
    row = cancel_monitoring_target(db, tid)
    if not row:
        raise HTTPException(404, "Monitoring target not found")
    db.add(Audit(actor=request.state.actor, action="monitor_cancelled", target=tid))
    db.commit()
    return MonitorTargetOut.model_validate(row)


@router.get("/targets/{tid}/snapshots")
def target_snapshots(
    tid: str,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    if not db.get(MonitoringTarget, tid):
        raise HTTPException(404, "Monitoring target not found")
    total = (
        db.scalar(
            select(func.count())
            .select_from(MonitoringSnapshot)
            .where(MonitoringSnapshot.target_id == tid)
        )
        or 0
    )
    rows = list(
        db.scalars(
            select(MonitoringSnapshot)
            .where(MonitoringSnapshot.target_id == tid)
            .order_by(MonitoringSnapshot.id.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "status": r.status,
                "snapshot": r.snapshot,
                "changes": r.changes,
                "captured_at": r.captured_at.isoformat(),
            }
            for r in rows
        ],
    }


@router.get("/alerts")
def list_alerts(
    acknowledged: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    filters = (
        [MonitoringAlert.acknowledged == acknowledged]
        if acknowledged is not None
        else []
    )
    total = db.scalar(select(func.count()).select_from(MonitoringAlert).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(MonitoringAlert)
            .where(*filters)
            .order_by(MonitoringAlert.id.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [
            {
                "id": a.id,
                "target_id": a.target_id,
                "snapshot_id": a.snapshot_id,
                "change_type": a.change_type,
                "severity": a.severity,
                "summary": a.summary,
                "details": a.details,
                "acknowledged": a.acknowledged,
                "created_at": a.created_at.isoformat(),
            }
            for a in rows
        ],
    }


@router.get("/alerts/export")
def alerts_export(
    format: Literal["csv", "xlsx"] = "csv",
    db: Session = Depends(get_db),
) -> Response:
    content, media, ext = export_alerts(db, format)
    return Response(
        content,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="monitoring_alerts.{ext}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
