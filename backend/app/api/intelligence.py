"""Intelligence repository, blacklist, status, look-alike and infrastructure APIs."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.correlation_agent import CorrelationAgent
from app.core.database import get_db
from app.core.security import access
from app.models import Indicator
from app.models.workflow import Audit
from app.services.blacklist_service import (
    get_indicator_statuses,
    import_blacklist_entries,
    list_blacklist,
    lookup_blacklist,
    set_indicator_status,
)
from app.services.correlation_service import (
    correlate_infrastructure,
    list_infrastructure_relations,
)

router = APIRouter(prefix="/intelligence", tags=["Intelligence"])
_agent = CorrelationAgent()


class BlacklistImportItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    indicator_type: str = Field(min_length=1, max_length=50)
    value: str = Field(min_length=1, max_length=2048)
    source: str = Field(min_length=1, max_length=150)
    reliability: Literal["high", "medium", "low", "unverified"] = "unverified"
    status: Literal[
        "Confirmed Blacklisted", "Reported", "Suspected", "Not Found", "Unknown"
    ] = "Reported"
    category: str | None = Field(default=None, max_length=100)
    reason: str | None = Field(default=None, max_length=2000)
    source_timestamp: str | None = Field(default=None, max_length=64)
    previous_complaints: int = Field(default=0, ge=0)
    previous_actions: list[str] = Field(default_factory=list, max_length=50)
    active: bool = True


class BlacklistImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    entries: list[BlacklistImportItem] = Field(min_length=1, max_length=500)


class BlacklistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    indicator_type: str
    normalized_value: str
    source: str
    reliability: str
    status: str
    category: str | None
    reason: str | None
    source_timestamp: datetime | None
    previous_complaints: int
    previous_actions: list
    active: bool
    created_at: datetime


class IndicatorStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    indicator_type: str = Field(min_length=1, max_length=50)
    value: str = Field(min_length=1, max_length=2048)
    status: Literal[
        "New",
        "Previously Reported",
        "Blacklisted",
        "Under Monitoring",
        "Previously Actioned",
        "Whitelisted",
        "Benign",
    ]
    notes: str | None = Field(default=None, max_length=2000)
    source: str = Field(default="officer", min_length=1, max_length=120)
    previous_complaints: int | None = Field(default=None, ge=0)
    previous_actions: list[str] | None = Field(default=None, max_length=50)


class IndicatorStatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    indicator_type: str
    normalized_value: str
    status: str
    notes: str | None
    source: str
    previous_complaints: int
    previous_actions: list
    updated_by: str | None
    created_at: datetime
    updated_at: datetime


class LookalikeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidates: list[str] = Field(min_length=1, max_length=100)
    references: list[str] = Field(default_factory=list, max_length=200)
    max_edit_distance: int = Field(default=2, ge=1, le=3)


class InfrastructureRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")
    host: str = Field(min_length=1, max_length=253)
    ips: list[str] = Field(default_factory=list, max_length=50)
    nameservers: list[str] = Field(default_factory=list, max_length=50)
    cert_sha256: str | None = Field(default=None, max_length=128)
    historical_ips: list[str] = Field(default_factory=list, max_length=100)
    registrar: str | None = Field(default=None, max_length=200)
    abuse_contacts: list[str] = Field(default_factory=list, max_length=20)
    redirects_to: list[str] = Field(default_factory=list, max_length=20)
    payment_identifiers: list[str] = Field(default_factory=list, max_length=50)


class InfrastructureCorrelateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    case_id: str | None = Field(default=None, max_length=64)
    source: str = Field(default="infrastructure_correlation", max_length=150)
    records: list[InfrastructureRecord] = Field(min_length=1, max_length=100)


class InfrastructureRelationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    case_id: str | None
    relation_type: str
    pivot_value: str
    source_entity: str
    target_entity: str
    provenance: dict
    source: str
    note: str
    observed_at: datetime


@router.post("/blacklist/import")
def blacklist_import(
    data: BlacklistImportRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    result = import_blacklist_entries(
        db, [e.model_dump() for e in data.entries], actor=request.state.actor
    )
    db.add(Audit(actor=request.state.actor, action="blacklist_import", target="blacklist"))
    db.commit()
    return result


@router.get("/blacklist")
def blacklist_list(
    indicator_type: str | None = None,
    status: str | None = None,
    source: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    page = list_blacklist(
        db,
        indicator_type=indicator_type,
        status=status,
        source=source,
        skip=skip,
        limit=limit,
    )
    return {
        "total": page["total"],
        "items": [BlacklistOut.model_validate(r).model_dump(mode="json") for r in page["items"]],
    }


@router.get("/blacklist/lookup")
def blacklist_lookup(
    indicator_type: str = Query(min_length=1, max_length=50),
    value: str = Query(min_length=1, max_length=2048),
    db: Session = Depends(get_db),
) -> dict:
    return lookup_blacklist(db, indicator_type, value)


@router.put("/indicators/status")
@access("investigator", "reviewer")
def update_indicator_status(
    data: IndicatorStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
) -> IndicatorStatusOut:
    try:
        row = set_indicator_status(
            db,
            indicator_type=data.indicator_type,
            value=data.value,
            status=data.status,
            actor=request.state.actor,
            notes=data.notes,
            source=data.source,
            previous_complaints=data.previous_complaints,
            previous_actions=data.previous_actions,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    db.add(
        Audit(
            actor=request.state.actor,
            action="indicator_status",
            target=f"{row.indicator_type}:{row.normalized_value[:100]}",
        )
    )
    db.commit()
    return IndicatorStatusOut.model_validate(row)


@router.get("/indicators/status")
def indicator_status_list(
    indicator_type: str | None = None,
    status: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    page = get_indicator_statuses(
        db, indicator_type=indicator_type, status=status, skip=skip, limit=limit
    )
    return {
        "total": page["total"],
        "items": [
            IndicatorStatusOut.model_validate(r).model_dump(mode="json")
            for r in page["items"]
        ],
    }


@router.post("/correlation/lookalikes")
def find_lookalikes(
    data: LookalikeRequest, db: Session = Depends(get_db)
) -> dict:
    refs = list(data.references)
    if not refs:
        refs = list(
            db.scalars(
                select(Indicator.normalized_value)
                .where(
                    Indicator.indicator_type == "domain",
                    Indicator.normalized_value.is_not(None),
                )
                .distinct()
                .limit(500)
            )
        )
    leads = _agent.find_lookalikes(
        data.candidates, refs, max_edit_distance=data.max_edit_distance
    )
    return {
        "total_leads": len(leads),
        "reference_count": len(refs),
        "items": leads,
    }


@router.post("/infrastructure/correlate")
def infra_correlate(
    data: InfrastructureCorrelateRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    edges = correlate_infrastructure(
        db,
        [r.model_dump() for r in data.records],
        case_id=data.case_id,
        source=data.source,
    )
    db.add(
        Audit(
            actor=request.state.actor,
            action="infra_correlate",
            target=data.case_id or "standalone",
        )
    )
    db.commit()
    return {"total_relations": len(edges), "items": edges}


@router.get("/infrastructure/relations")
def infra_relations(
    relation_type: str | None = None,
    pivot_value: str | None = None,
    case_id: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    page = list_infrastructure_relations(
        db,
        relation_type=relation_type,
        pivot_value=pivot_value,
        case_id=case_id,
        skip=skip,
        limit=limit,
    )
    return {
        "total": page["total"],
        "items": [
            InfrastructureRelationOut.model_validate(r).model_dump(mode="json")
            for r in page["items"]
        ],
    }
