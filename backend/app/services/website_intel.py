"""Consolidated per-website intelligence record service & exports (Requirement C)."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.risk import assess_website_risk, get_active_website_config
from app.models.processing import WebsiteIntelligence
from app.services.classification import classify_entity
from app.services.payment_risk import get_active_payment_config, score_payment_risk


def _csv_safe(value: Any) -> Any:
    """Prevent spreadsheet formula injection in CSV/XLSX exports."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def create_or_update_website_intel(
    db: Session,
    *,
    complaint_id: int,
    original_url: str,
    final_url: str | None = None,
    case_id: str | None = None,
    complaint_text: str = "",
    website_title: str = "",
    website_text: str = "",
    website_flags: list[str] | None = None,
    domain_flags: list[str] | None = None,
    domain_age_days: int | None = None,
    hosting: str | None = None,
    ip_addresses: list[str] | None = None,
    payment_result: dict | None = None,
    blacklist_status: str = "Unknown",
    blacklist_source: str | None = None,
    previous_complaints: int = 0,
    previous_actions: list[str] | None = None,
    lookalike_count: int = 0,
    redirect_count: int = 0,
    infra_relation_types: list[str] | None = None,
    evidence_ids: list[str] | None = None,
    evidence_captured_at: datetime | None = None,
    use_local_llm: bool = False,
) -> WebsiteIntelligence:
    target = final_url or original_url
    host = (urlsplit(target).hostname or "").lower()

    # Payment risk B(h)
    pw, pt, pver = get_active_payment_config(db)
    pay_risk = score_payment_risk(
        payment_result or {},
        text=f"{complaint_text}\n{website_text}",
        weights=pw,
        thresholds=pt,
        config_version=pver,
    )

    # Website risk B(i)/(j)
    ww, wt, wver = get_active_website_config(db)
    web_risk = assess_website_risk(
        website_flags=website_flags,
        domain_flags=domain_flags,
        payment_risk_pct=pay_risk["payment_risk_pct"],
        blacklist_status=blacklist_status,
        previous_complaints=previous_complaints,
        previous_actions=previous_actions,
        lookalike_count=lookalike_count,
        redirect_count=redirect_count,
        infra_relation_types=infra_relation_types,
        weights=ww,
        thresholds=wt,
        config_version=wver,
        evidence_refs=evidence_ids,
    )

    # Classification B(k)
    cls = classify_entity(
        complaint_text=complaint_text,
        website_title=website_title,
        website_text=website_text,
        website_flags=website_flags,
        domain_flags=domain_flags,
        payment_methods=pay_risk["payment_modes"],
        payment_red_flags=[f["flag"] for f in pay_risk["red_flags"]],
        blacklist_status=blacklist_status,
        use_local_llm=use_local_llm,
    )

    rec = db.scalar(
        select(WebsiteIntelligence).where(
            WebsiteIntelligence.complaint_id == complaint_id,
            WebsiteIntelligence.original_url == original_url,
        )
    )
    ev_list = list(evidence_ids or [])
    if rec is None:
        rec = WebsiteIntelligence(
            complaint_id=complaint_id,
            case_id=case_id,
            original_url=original_url,
        )
        db.add(rec)

    rec.case_id = case_id or rec.case_id
    rec.final_url = final_url
    rec.domain = host
    rec.website_type = cls["website_type"]
    rec.fraud_type = cls["category"]
    rec.blacklist_status = blacklist_status
    rec.blacklist_source = blacklist_source
    rec.domain_age_days = domain_age_days
    rec.hosting = hosting
    rec.ip_addresses = list(ip_addresses or [])
    rec.payment_mode = pay_risk["payment_modes"]
    rec.gateway_domains = pay_risk["gateway_domains"]
    rec.anonymous_transfer = pay_risk["anonymous_payment"]
    rec.suspicious_payment = pay_risk["suspicious_payment"]
    rec.payment_red_flags = [f["flag"] for f in pay_risk["red_flags"]]
    rec.website_red_flags = [r["flag"] for r in web_risk["reasons"] if r["dimension"] != "payment"]
    rec.payment_risk_pct = pay_risk["payment_risk_pct"]
    rec.weighted_risk_score = web_risk["weighted_risk_score"]
    rec.red_flag_count = web_risk["red_flag_count"]
    rec.applicable_criteria = web_risk["applicable_criteria"]
    rec.red_flag_pct = web_risk["red_flag_pct"]
    rec.risk_level = web_risk["risk_level"]
    rec.scoring_config_version = wver
    rec.ai_confidence = cls["ai_confidence"]
    rec.evidence_available = bool(ev_list)
    rec.evidence_ids = ev_list
    rec.recommended_action = (
        "Pending human verification before any draft notice or action"
        if web_risk["risk_level"] in ("High", "Critical")
        else "Standard analyst review"
    )
    rec.evidence_captured_at = evidence_captured_at or (
        datetime.now(UTC).replace(tzinfo=None) if ev_list else None
    )
    db.commit()
    db.refresh(rec)
    return rec


def list_website_intel(
    db: Session,
    *,
    complaint_id: int | None = None,
    domain: str | None = None,
    risk_level: str | None = None,
    verification_status: str | None = None,
    blacklist_status: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> dict:
    filters = []
    if complaint_id is not None:
        filters.append(WebsiteIntelligence.complaint_id == complaint_id)
    if domain:
        filters.append(WebsiteIntelligence.domain == domain.strip().lower())
    if risk_level:
        filters.append(WebsiteIntelligence.risk_level == risk_level)
    if verification_status:
        filters.append(WebsiteIntelligence.verification_status == verification_status)
    if blacklist_status:
        filters.append(WebsiteIntelligence.blacklist_status == blacklist_status)
    total = (
        db.scalar(select(func.count()).select_from(WebsiteIntelligence).where(*filters))
        or 0
    )
    rows = list(
        db.scalars(
            select(WebsiteIntelligence)
            .where(*filters)
            .order_by(WebsiteIntelligence.updated_at.desc(), WebsiteIntelligence.id)
            .offset(skip)
            .limit(limit)
        )
    )
    return {"total": total, "items": rows}


EXPORT_FIELDS = (
    "id",
    "complaint_id",
    "original_url",
    "final_url",
    "domain",
    "website_type",
    "fraud_type",
    "blacklist_status",
    "blacklist_source",
    "domain_age_days",
    "hosting",
    "payment_mode",
    "gateway_domains",
    "anonymous_transfer",
    "suspicious_payment",
    "payment_risk_pct",
    "weighted_risk_score",
    "red_flag_count",
    "applicable_criteria",
    "red_flag_pct",
    "risk_level",
    "scoring_config_version",
    "verification_status",
    "recommended_action",
)


def export_records_bytes(rows: list[dict[str, Any]], fmt: str) -> tuple[bytes, str, str]:
    """Export records as formula-safe CSV or XLSX."""
    safe_rows = [{k: _csv_safe(r.get(k)) for k in (rows[0].keys() if rows else EXPORT_FIELDS)} for r in rows]
    if fmt == "csv":
        buf = io.StringIO()
        cols = list(safe_rows[0].keys()) if safe_rows else list(EXPORT_FIELDS)
        writer = csv.DictWriter(buf, fieldnames=cols)
        writer.writeheader()
        writer.writerows(safe_rows)
        return buf.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8", "csv"
    df = pd.DataFrame(safe_rows) if safe_rows else pd.DataFrame(columns=list(EXPORT_FIELDS))
    out = io.BytesIO()
    df.to_excel(out, index=False, engine="openpyxl")
    return (
        out.getvalue(),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "xlsx",
    )
