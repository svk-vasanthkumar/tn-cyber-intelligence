import hashlib
import os
import re
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.complaint import Complaint
from app.models.workflow import Case

router = APIRouter(tags=["Priority"])
from app.models.workflow import Assessment


class Policy(BaseModel):
    weights: dict[str, Annotated[int, Field(ge=0, le=100)]] = {
        "http_only": 5,
        "ip_host": 10,
        "userinfo": 20,
        "punycode": 8,
        "deep_host": 5,
        "encoded": 4,
        "long_url": 3,
        "url_keywords": 6,
        "external_action": 15,
        "meta_refresh": 5,
        "script_redirect_hint": 8,
        "recent_registration": 15,
        "advance_fee": 18,
        "shared_payment": 25,
        "invalid_payment_uri": 8,
        "shared_indicator": 15,
        "urgency": 8,
        "credential_request": 20,
    }
    thresholds: tuple[int, int, int] = (25, 50, 75)


policy = Policy.model_validate_json(os.getenv("TN_RISK_POLICY", "{}"))
if not 0 < policy.thresholds[0] < policy.thresholds[1] < policy.thresholds[2] <= 100:
    raise ValueError("Invalid priority thresholds")


def level(score: int) -> str:
    return ("Low", "Medium", "High", "Critical")[
        sum(score >= t for t in policy.thresholds)
    ]


class Factor(BaseModel):
    dimension: str
    reason: str
    points: int
    reference: str


class Priority(BaseModel):
    version: str
    score: int
    level: str
    dimensions: dict[str, int | None]
    contributions: list[Factor]
    coverage: list[str]
    missing: list[str]
    interpretation: str = (
        "Provisional review priority only. Missing evidence cannot establish safety."
    )


def score(state: dict) -> Priority:
    dims = {k: None for k in ("website", "domain", "payment", "correlation", "context")}
    seen = set()
    factors = []

    def add(dim: str, key: str, ref: str) -> None:
        if key in seen or key not in policy.weights:
            return
        seen.add(key)
        points = policy.weights[key]
        dims[dim] = min(100, (dims[dim] or 0) + points)
        factors.append(
            Factor(
                dimension=dim,
                reason=key.replace("_", " "),
                points=points,
                reference=ref,
            )
        )

    missing = []
    for key in ("website", "domain", "payment"):
        if key not in state:
            continue
        dims[key] = 0
        rows = [state[key]] if key == "payment" else state[key]
        for i, row in enumerate(rows):
            path = "/" + key + ("" if key == "payment" else f"/{i}")
            missing.extend(f"{path}: {field}" for field in row.get("unknown", []))
            for flag in row["flags"]:
                add(key, flag, path + "/flags")
    if "correlation" in state:
        dims["correlation"] = 0
        if state["correlation"] and "shared_payment" not in seen:
            add("correlation", "shared_indicator", "/correlation")
    if "complaint" in state:
        dims["context"] = 0
        for k, pattern in {
            "urgency": r"\burgent\b|\bimmediately\b|உடனே|\budane\b",
            "credential_request": (
                r"\b(?:share|send|enter|give|provide)\s+(?:your\s+|the\s+)?(?:otp|password|pin)\b"
                r"|\botp\s+(?:share|anup\w*|kud\w*)\b"
                r"|கடவுச்சொல்|ஓடிபி"
            ),
        }.items():
            if re.search(pattern, state["complaint"]["description"], re.I):
                add("context", k, "/complaint/description")
    total = min(100, sum(v or 0 for v in dims.values()))
    covered = [k for k, v in dims.items() if v is not None]
    return Priority(
        version="mvp-1-"
        + hashlib.sha256(policy.model_dump_json().encode()).hexdigest()[:12],
        score=total,
        level=level(total) if covered else "Unknown",
        dimensions=dims,
        contributions=factors,
        coverage=covered,
        missing=missing + [k for k in dims if k not in covered],
    )


def assess(db: Session, uid: str, state: dict) -> dict:
    result = score(state)
    details = result.model_dump()
    db.add(Assessment(case_id=uid, level=result.level, details=details))
    db.flush()
    return details


class History(BaseModel):
    investigation_id: str
    review_status: str
    created_at: datetime
    priority: Priority


@router.get("/complaints/{cid}/risk-history")
def history(cid: int, db: Session = Depends(get_db)) -> list[History]:
    if db.get(Complaint, cid) is None:
        raise HTTPException(404, "Complaint not found")
    rows = db.execute(
        select(Assessment, Case)
        .join(Case)
        .where(Case.complaint_id == cid)
        .order_by(Assessment.id.desc())
    )
    return [
        History(
            investigation_id=c.id,
            review_status=c.review_status,
            created_at=a.created_at,
            priority=a.details,
        )
        for a, c in rows
    ]
