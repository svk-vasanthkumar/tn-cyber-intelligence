"""Lightweight persistent periodic monitoring service (Requirement B(p)).

Detects changes across IP, DNS, hosting, registrar, TLS certificate, website content,
payment gateways, payment identifiers, related domains, blacklist status and availability.
Anti-overlap locking, restart recovery, bounded concurrency and offline-safe operation.
"""

from __future__ import annotations

import logging
import os
import threading
from datetime import UTC, datetime, timedelta
from typing import Any, Callable

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.processing import MonitoringAlert, MonitoringSnapshot, MonitoringTarget
from app.services.blacklist_service import lookup_blacklist
from app.services.collector import collect_website
from app.services.domain_intel import collect_domain_intelligence
from app.services.website_intel import export_records_bytes

log = logging.getLogger(__name__)
_MONITOR_SEM = threading.BoundedSemaphore(1)

MONITORED_FIELDS = (
    "ip_addresses",
    "dns_records",
    "hosting",
    "registrar",
    "tls_cert_sha256",
    "content_sha256",
    "payment_gateways",
    "payment_identifiers",
    "related_domains",
    "blacklist_status",
    "availability",
)

_HIGH_SEVERITY = {
    "blacklist_status",
    "payment_gateways",
    "payment_identifiers",
    "content_sha256",
    "tls_cert_sha256",
}


def monitoring_enabled() -> bool:
    return os.environ.get("TN_MONITORING_ENABLED", "0") == "1"


def compute_snapshot_changes(previous: dict[str, Any], current: dict[str, Any]) -> list[dict[str, Any]]:
    """Detect structured changes across all 11 monitored fields."""
    if not previous:
        return []
    changes: list[dict[str, Any]] = []
    for field in MONITORED_FIELDS:
        old_val = previous.get(field)
        new_val = current.get(field)
        if old_val != new_val:
            changes.append(
                {
                    "field": field,
                    "previous": old_val,
                    "current": new_val,
                    "severity": "high" if field in _HIGH_SEVERITY else "medium",
                }
            )
    return changes


def run_monitoring_check(
    db: Session,
    target_id: str,
    *,
    snapshot_override: dict[str, Any] | None = None,
    fetcher: Callable[[MonitoringTarget], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run one bounded, non-overlapping monitoring check and emit alerts on diffs."""
    # Atomic anti-overlap claim
    claimed = db.execute(
        update(MonitoringTarget)
        .where(
            MonitoringTarget.id == target_id,
            MonitoringTarget.running.is_(False),
        )
        .values(running=True, last_status="running")
    ).rowcount
    db.commit()
    target = db.get(MonitoringTarget, target_id)
    if target is None:
        raise LookupError("Monitoring target not found")
    if not claimed:
        return {"status": "already_running", "target_id": target_id, "changes": []}

    if not _MONITOR_SEM.acquire(blocking=False):
        target.running = False
        target.last_status = "busy"
        db.commit()
        return {"status": "busy", "target_id": target_id, "changes": []}

    try:
        if snapshot_override is not None:
            current = dict(snapshot_override)
            status = str(current.get("availability") or "collected")
        elif fetcher is not None:
            current = fetcher(target)
            status = str(current.get("availability") or "collected")
        elif not monitoring_enabled():
            target.running = False
            target.last_status = "disabled"
            db.commit()
            return {
                "status": "disabled",
                "target_id": target_id,
                "reason": "TN_MONITORING_ENABLED is not enabled",
                "changes": [],
            }
        else:
            if target.target_type == "url":
                w = collect_website(target.target, db=db, use_cache=False)
                bl = lookup_blacklist(db, "url", target.target)
                current = {
                    "ip_addresses": [],
                    "dns_records": {},
                    "hosting": None,
                    "registrar": None,
                    "tls_cert_sha256": None,
                    "content_sha256": w.get("html_sha256"),
                    "payment_gateways": [],
                    "payment_identifiers": sorted(
                        {
                            c["normalized_value"]
                            for c in (w.get("contact_details") or [])
                            if c["indicator_type"] in ("upi", "payment_link")
                        }
                    ),
                    "related_domains": [],
                    "blacklist_status": bl["status"],
                    "availability": w.get("status"),
                }
                status = w.get("status", "unavailable")
            else:
                d = collect_domain_intelligence(target.target, db=db, use_cache=False)
                bl = lookup_blacklist(db, "domain", target.target)
                current = {
                    "ip_addresses": d.get("dns", {}).get("resolved_ips", []),
                    "dns_records": d.get("dns", {}).get("records", {}),
                    "hosting": d.get("asn_hosting_cdn", {}).get("hosting"),
                    "registrar": d.get("rdap", {}).get("registrar"),
                    "tls_cert_sha256": d.get("tls", {}).get("sha256_fingerprint"),
                    "content_sha256": None,
                    "payment_gateways": [],
                    "payment_identifiers": [],
                    "related_domains": d.get("rdap", {}).get("nameservers", []),
                    "blacklist_status": bl["status"],
                    "availability": d.get("availability"),
                }
                status = d.get("availability", "unavailable")

        changes = compute_snapshot_changes(target.last_snapshot or {}, current)
        snap = MonitoringSnapshot(
            target_id=target.id, status=status, snapshot=current, changes=changes
        )
        db.add(snap)
        db.flush()

        alerts_created = 0
        open_alerts = list(
            db.scalars(
                select(MonitoringAlert).where(
                    MonitoringAlert.target_id == target.id,
                    MonitoringAlert.acknowledged.is_(False),
                )
            )
        )
        open_keys = {
            (a.change_type, str((a.details or {}).get("current")))
            for a in open_alerts
        }
        for ch in changes:
            dedupe_key = (ch["field"], str(ch["current"]))
            if dedupe_key in open_keys:
                continue
            open_keys.add(dedupe_key)
            db.add(
                MonitoringAlert(
                    target_id=target.id,
                    snapshot_id=snap.id,
                    change_type=ch["field"],
                    severity=ch["severity"],
                    summary=f"{target.target}: {ch['field']} changed",
                    details=ch,
                )
            )
            alerts_created += 1

        now_utc = datetime.now(UTC).replace(tzinfo=None)
        target.last_snapshot = current
        target.last_status = status
        target.last_run_at = now_utc
        target.next_run_at = now_utc + timedelta(seconds=target.interval_seconds)
        target.running = False
        db.commit()
        return {
            "status": status,
            "target_id": target.id,
            "snapshot_id": snap.id,
            "changes": changes,
            "alerts_created": alerts_created,
        }
    except Exception as exc:
        db.rollback()
        db.execute(
            update(MonitoringTarget)
            .where(MonitoringTarget.id == target_id)
            .values(running=False, last_status="error")
        )
        db.commit()
        log.warning("monitoring_check_failed target=%s type=%s", target_id, type(exc).__name__)
        return {"status": "error", "target_id": target_id, "error": type(exc).__name__, "changes": []}
    finally:
        _MONITOR_SEM.release()


def cancel_monitoring_target(db: Session, target_id: str) -> MonitoringTarget | None:
    row = db.get(MonitoringTarget, target_id)
    if not row:
        return None
    row.enabled = False
    row.running = False
    row.last_status = "cancelled"
    db.commit()
    db.refresh(row)
    return row


def recover_interrupted_monitoring(db: Session) -> int:
    """Clear stale running flags left over from an unclean shutdown."""
    stale = list(db.scalars(select(MonitoringTarget).where(MonitoringTarget.running.is_(True))))
    for target in stale:
        target.running = False
        target.last_status = "interrupted"
    if stale:
        db.commit()
        log.warning("recovered_interrupted_monitoring count=%d", len(stale))
    return len(stale)


def export_alerts(db: Session, fmt: str) -> tuple[bytes, str, str]:
    rows = [
        {
            "id": a.id,
            "target_id": a.target_id,
            "snapshot_id": a.snapshot_id,
            "change_type": a.change_type,
            "severity": a.severity,
            "summary": a.summary,
            "acknowledged": a.acknowledged,
            "created_at": a.created_at.isoformat(),
        }
        for a in db.scalars(select(MonitoringAlert).order_by(MonitoringAlert.id.desc()))
    ]
    return export_records_bytes(rows, fmt)
