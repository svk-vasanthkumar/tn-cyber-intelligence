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


EXTENDED_WEBSITE_WEIGHTS: dict[str, int] = {
    **policy.weights,
    "password_field": 15,
    "login": 6,
    "payment_form": 10,
    "confirmed_blacklisted": 30,
    "reported_blacklist": 18,
    "previously_actioned": 22,
    "previous_complaints": 15,
    "lookalike_domain": 16,
    "suspicious_redirect": 12,
    "shared_ip": 8,
    "shared_ns": 6,
    "shared_cert": 10,
}


def get_active_website_config(
    db: Session | None = None,
) -> tuple[dict[str, int], list[int], str]:
    import json as _json

    from app.models.processing import ScoringConfig

    if db is not None:
        cfg = db.scalar(
            select(ScoringConfig)
            .where(ScoringConfig.scope == "website", ScoringConfig.active.is_(True))
            .order_by(ScoringConfig.id.desc())
        )
        if cfg:
            return dict(cfg.weights), list(cfg.thresholds), cfg.version_tag
    raw = _json.dumps(
        {"w": EXTENDED_WEBSITE_WEIGHTS, "t": list(policy.thresholds)}, sort_keys=True
    ).encode("utf-8")
    return (
        dict(EXTENDED_WEBSITE_WEIGHTS),
        list(policy.thresholds),
        "web-v1-" + hashlib.sha256(raw).hexdigest()[:12],
    )


def assess_website_risk(
    *,
    website_flags: list[str] | None = None,
    domain_flags: list[str] | None = None,
    payment_risk_pct: float = 0.0,
    blacklist_status: str = "Unknown",
    previous_complaints: int = 0,
    previous_actions: list[str] | None = None,
    lookalike_count: int = 0,
    redirect_count: int = 0,
    infra_relation_types: list[str] | None = None,
    context_flags: list[str] | None = None,
    weights: dict[str, int] | None = None,
    thresholds: list[int] | None = None,
    config_version: str | None = None,
    evidence_refs: list[str] | None = None,
) -> dict:
    """Extended B(i)/B(j) website risk profile with separate red-flag count & weighted score."""
    import json as _json

    w = dict(weights or EXTENDED_WEBSITE_WEIGHTS)
    t = list(thresholds or policy.thresholds)
    ver = config_version or (
        "web-v1-"
        + hashlib.sha256(
            _json.dumps({"w": w, "t": t}, sort_keys=True).encode("utf-8")
        ).hexdigest()[:12]
    )

    reasons: list[dict] = []
    seen: set[str] = set()

    def add(key: str, dimension: str, ref: str) -> None:
        if key in seen or key not in w:
            return
        seen.add(key)
        reasons.append(
            {
                "flag": key,
                "dimension": dimension,
                "points": w[key],
                "reason": key.replace("_", " "),
                "evidence_ref": ref,
            }
        )

    for f in website_flags or ():
        add(f, "website", "website.flags")
    for f in domain_flags or ():
        add(f, "domain", "domain.flags")
    for f in context_flags or ():
        add(f, "context", "context.flags")
    for rel in infra_relation_types or ():
        if rel in ("shared_ip", "shared_ns", "shared_cert"):
            add(rel, "infrastructure", f"infrastructure.{rel}")

    if blacklist_status == "Confirmed Blacklisted":
        add("confirmed_blacklisted", "intelligence", "blacklist.confirmed")
    elif blacklist_status in ("Reported", "Suspected"):
        add("reported_blacklist", "intelligence", "blacklist.reported")
    if previous_actions:
        add("previously_actioned", "history", "history.actions")
    if previous_complaints > 0:
        add("previous_complaints", "history", "history.complaints")
    if lookalike_count > 0:
        add("lookalike_domain", "domain", "correlation.lookalikes")
    if redirect_count > 0:
        add("suspicious_redirect", "website", "website.redirect_chain")

    applicable = len(w)
    base_points = sum(r["points"] for r in reasons)
    # Include bounded contribution from payment risk percentage (up to 30 pts)
    payment_pts = round(min(30.0, max(0.0, payment_risk_pct) * 0.30), 2)
    if payment_pts > 0:
        reasons.append(
            {
                "flag": "payment_risk_contribution",
                "dimension": "payment",
                "points": payment_pts,
                "reason": f"weighted payment risk ({payment_risk_pct:.1f}%)",
                "evidence_ref": "payment_risk.payment_risk_pct",
            }
        )
    weighted_score = round(min(100.0, base_points + payment_pts), 2)
    red_flag_count = len(seen)
    red_flag_pct = round((red_flag_count / max(1, applicable)) * 100.0, 2)
    risk_level = ("Low", "Medium", "High", "Critical")[
        sum(weighted_score >= thr for thr in t)
    ]

    return {
        "scoring_config_version": ver,
        "red_flag_count": red_flag_count,
        "applicable_criteria": applicable,
        "weighted_risk_score": weighted_score,
        "red_flag_pct": red_flag_pct,
        "risk_level": risk_level,
        "payment_risk_pct": round(payment_risk_pct, 2),
        "reasons": reasons,
        "evidence_references": list(evidence_refs or []),
        "interpretation": (
            "Provisional review risk score only. Risk scores are NOT fraud probabilities."
        ),
    }
