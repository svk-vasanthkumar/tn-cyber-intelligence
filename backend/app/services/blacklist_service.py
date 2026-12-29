"""Local authorised blacklist repository, indicator status and TTL cache helpers."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import (
    BLACKLIST_STATUSES,
    INTELLIGENCE_STATUSES,
    blacklist_feeds_enabled,
    intel_cache_ttl_seconds,
)
from app.models.intelligence import BlacklistEntry, IndicatorStatus, IntelligenceCache
from app.utils.normalizer import normalize_indicator

Reliability = Literal["high", "medium", "low", "unverified"]
BlacklistStatus = Literal[
    "Confirmed Blacklisted", "Reported", "Suspected", "Not Found", "Unknown"
]
IntelStatus = Literal[
    "New",
    "Previously Reported",
    "Blacklisted",
    "Under Monitoring",
    "Previously Actioned",
    "Whitelisted",
    "Benign",
]

_STATUS_RANK = {
    "Confirmed Blacklisted": 4,
    "Reported": 3,
    "Suspected": 2,
    "Not Found": 1,
    "Unknown": 0,
}


def make_cache_key(kind: str, target: str) -> str:
    return hashlib.sha256(f"{kind}:{target.strip().lower()}".encode("utf-8")).hexdigest()


def cache_get(db: Session, kind: str, target: str) -> dict | None:
    """Return cached intelligence payload if present and unexpired."""
    if intel_cache_ttl_seconds() <= 0:
        return None
    key = make_cache_key(kind, target)
    row = db.get(IntelligenceCache, key)
    if not row:
        return None
    now_utc = datetime.now(UTC).replace(tzinfo=None)
    exp = row.expires_at.replace(tzinfo=None) if row.expires_at.tzinfo else row.expires_at
    if exp <= now_utc:
        return None
    return {
        "cached": True,
        "kind": row.kind,
        "target": row.target,
        "source": row.source,
        "status": row.status,
        "fetched_at": row.fetched_at.isoformat(),
        "expires_at": row.expires_at.isoformat(),
        "payload": row.payload,
    }


def cache_set(
    db: Session,
    kind: str,
    target: str,
    payload: dict,
    *,
    source: str,
    status: str = "ok",
    ttl_seconds: int | None = None,
) -> None:
    ttl = intel_cache_ttl_seconds() if ttl_seconds is None else max(0, ttl_seconds)
    if ttl <= 0:
        return
    now_utc = datetime.now(UTC).replace(tzinfo=None)
    exp = now_utc + timedelta(seconds=ttl)
    key = make_cache_key(kind, target)
    row = db.get(IntelligenceCache, key)
    if row is None:
        row = IntelligenceCache(
            cache_key=key,
            kind=kind,
            target=target,
            payload=payload,
            source=source,
            status=status,
            fetched_at=now_utc,
            expires_at=exp,
        )
        db.add(row)
    else:
        row.payload = payload
        row.source = source
        row.status = status
        row.fetched_at = now_utc
        row.expires_at = exp
    db.commit()


def import_blacklist_entries(
    db: Session, entries: list[dict], *, actor: str
) -> dict:
    """Import authorised local blacklist records idempotently (upsert by indicator+source)."""
    imported = 0
    updated = 0
    invalid = 0
    errors: list[dict] = []

    for idx, raw in enumerate(entries):
        ind_type = str(raw.get("indicator_type", "")).strip().lower()
        raw_val = str(raw.get("value", "")).strip()
        source = str(raw.get("source", "")).strip()
        status = str(raw.get("status", "Reported")).strip()
        if not ind_type or not raw_val or not source or status not in BLACKLIST_STATUSES:
            invalid += 1
            errors.append({"index": idx, "reason": "Invalid indicator, source or status"})
            continue
        norm = normalize_indicator(ind_type, raw_val)
        if not norm:
            invalid += 1
            errors.append({"index": idx, "reason": "Value could not be normalized"})
            continue

        existing = db.scalar(
            select(BlacklistEntry).where(
                BlacklistEntry.indicator_type == ind_type,
                BlacklistEntry.normalized_value == norm,
                BlacklistEntry.source == source,
            )
        )
        ts_val = raw.get("source_timestamp")
        if isinstance(ts_val, str):
            try:
                ts_val = datetime.fromisoformat(ts_val.replace("Z", "+00:00")).replace(
                    tzinfo=None
                )
            except ValueError:
                ts_val = None
        if existing is None:
            db.add(
                BlacklistEntry(
                    indicator_type=ind_type,
                    normalized_value=norm,
                    source=source,
                    reliability=str(raw.get("reliability", "unverified")),
                    status=status,
                    category=raw.get("category"),
                    reason=raw.get("reason"),
                    source_timestamp=ts_val,
                    previous_complaints=int(raw.get("previous_complaints", 0) or 0),
                    previous_actions=list(raw.get("previous_actions") or []),
                    imported_by=actor,
                    active=bool(raw.get("active", True)),
                )
            )
            imported += 1
        else:
            existing.status = status
            existing.reliability = str(raw.get("reliability", existing.reliability))
            existing.category = raw.get("category", existing.category)
            existing.reason = raw.get("reason", existing.reason)
            existing.source_timestamp = ts_val or existing.source_timestamp
            existing.previous_complaints = int(
                raw.get("previous_complaints", existing.previous_complaints) or 0
            )
            existing.previous_actions = list(
                raw.get("previous_actions", existing.previous_actions) or []
            )
            existing.active = bool(raw.get("active", True))
            existing.imported_by = actor
            updated += 1

    db.commit()
    return {
        "imported": imported,
        "updated": updated,
        "invalid": invalid,
        "errors": errors,
    }


def lookup_blacklist(
    db: Session,
    indicator_type: str,
    value: str,
    *,
    external_source_available: bool | None = None,
) -> dict:
    """Lookup local blacklist repository and distinguish Not Found vs Unknown (unavailable source)."""
    ind_type = indicator_type.strip().lower()
    norm = normalize_indicator(ind_type, value) or value.strip().lower()
    matches = list(
        db.scalars(
            select(BlacklistEntry).where(
                BlacklistEntry.indicator_type == ind_type,
                BlacklistEntry.normalized_value == norm,
                BlacklistEntry.active.is_(True),
            )
        )
    )
    feeds_ok = (
        blacklist_feeds_enabled()
        if external_source_available is None
        else external_source_available
    )
    if matches:
        best = max(matches, key=lambda m: _STATUS_RANK.get(m.status, 0))
        return {
            "indicator_type": ind_type,
            "normalized_value": norm,
            "status": best.status,
            "local_source_checked": True,
            "external_source_status": "enabled" if feeds_ok else "unavailable",
            "match_count": len(matches),
            "matches": [
                {
                    "id": m.id,
                    "source": m.source,
                    "status": m.status,
                    "reliability": m.reliability,
                    "category": m.category,
                    "reason": m.reason,
                    "source_timestamp": m.source_timestamp.isoformat()
                    if m.source_timestamp
                    else None,
                    "previous_complaints": m.previous_complaints,
                    "previous_actions": m.previous_actions,
                }
                for m in matches
            ],
            "note": "Blacklist match is an investigative lead and does not automatically establish fraud.",
        }

    # No local match: distinguish unavailable external source (Unknown) from clean lookup (Not Found)
    overall_status = "Not Found" if feeds_ok else "Unknown"
    return {
        "indicator_type": ind_type,
        "normalized_value": norm,
        "status": overall_status,
        "local_source_checked": True,
        "external_source_status": "enabled" if feeds_ok else "unavailable",
        "match_count": 0,
        "matches": [],
        "note": (
            "No local match found; external feed disabled/unavailable so overall status is Unknown."
            if not feeds_ok
            else "No match found in checked local and authorised sources."
        ),
    }


def list_blacklist(
    db: Session,
    *,
    indicator_type: str | None = None,
    status: str | None = None,
    source: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> dict:
    filters = [BlacklistEntry.active.is_(True)]
    if indicator_type:
        filters.append(BlacklistEntry.indicator_type == indicator_type.lower())
    if status:
        filters.append(BlacklistEntry.status == status)
    if source:
        filters.append(BlacklistEntry.source == source)
    total = db.scalar(select(func.count()).select_from(BlacklistEntry).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(BlacklistEntry)
            .where(*filters)
            .order_by(BlacklistEntry.id.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {"total": total, "items": rows}


def set_indicator_status(
    db: Session,
    *,
    indicator_type: str,
    value: str,
    status: str,
    actor: str,
    notes: str | None = None,
    source: str = "officer",
    previous_complaints: int | None = None,
    previous_actions: list[str] | None = None,
) -> IndicatorStatus:
    if status not in INTELLIGENCE_STATUSES:
        raise ValueError(f"Unsupported intelligence status: {status}")
    ind_type = indicator_type.strip().lower()
    norm = normalize_indicator(ind_type, value) or value.strip().lower()
    row = db.scalar(
        select(IndicatorStatus).where(
            IndicatorStatus.indicator_type == ind_type,
            IndicatorStatus.normalized_value == norm,
        )
    )
    if row is None:
        row = IndicatorStatus(
            indicator_type=ind_type,
            normalized_value=norm,
            status=status,
            notes=notes,
            source=source,
            previous_complaints=previous_complaints or 0,
            previous_actions=list(previous_actions or []),
            updated_by=actor,
        )
        db.add(row)
    else:
        row.status = status
        if notes is not None:
            row.notes = notes
        row.source = source
        if previous_complaints is not None:
            row.previous_complaints = previous_complaints
        if previous_actions is not None:
            row.previous_actions = list(previous_actions)
        row.updated_by = actor
    db.commit()
    db.refresh(row)
    return row


def get_indicator_statuses(
    db: Session,
    *,
    indicator_type: str | None = None,
    status: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> dict:
    filters = []
    if indicator_type:
        filters.append(IndicatorStatus.indicator_type == indicator_type.lower())
    if status:
        filters.append(IndicatorStatus.status == status)
    total = db.scalar(select(func.count()).select_from(IndicatorStatus).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(IndicatorStatus)
            .where(*filters)
            .order_by(IndicatorStatus.updated_at.desc(), IndicatorStatus.id.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {"total": total, "items": rows}
