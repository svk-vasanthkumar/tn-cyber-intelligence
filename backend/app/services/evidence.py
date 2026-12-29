import json
from hashlib import sha256
from hmac import compare_digest

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.workflow import Artifact

LIMIT = 4 * 1024 * 1024


def store(db: Session, uid: str, kind: str, source: str, content: bytes) -> Artifact:
    if not 0 < len(content) <= LIMIT:
        raise ValueError("Evidence size out of range")
    item = Artifact(
        case_id=uid,
        kind=kind,
        source=source,
        size=len(content),
        digest=sha256(content).hexdigest(),
        content=content,
    )
    db.add(item)
    db.flush()
    return item


def intact(item: Artifact) -> bool:
    return item.size == len(item.content) and compare_digest(
        sha256(item.content).hexdigest(), item.digest
    )


def manifest(db: Session, uid: str) -> list[Artifact]:
    return list(
        db.scalars(
            select(Artifact)
            .filter_by(case_id=uid)
            .order_by(Artifact.created_at, Artifact.id)
        )
    )


def collect(db: Session, uid: str, state: dict) -> list[str]:
    ids = []
    for key in ["website", "domain", "payment", "risk", "results"]:
        if key == "results" or key in state:
            data = json.dumps(
                state if key == "results" else state[key],
                sort_keys=True,
                ensure_ascii=False,
                allow_nan=False,
            ).encode()
            ids.append(store(db, uid, key, f"investigation/{uid}/{key}", data).id)
    return ids


def preserve_collected_evidence(
    db: Session,
    uid: str,
    snapshot: dict,
    *,
    payment_summary: dict | None = None,
    source_refs: list[str] | None = None,
) -> list[str]:
    """Preserve B(n) collected website metadata, HTML, QR images and screenshot with SHA-256."""
    preserved: list[str] = []
    final_url = snapshot.get("final_url") or snapshot.get("original_url") or "unknown"

    bundle = {
        "original_url": snapshot.get("original_url"),
        "final_url": snapshot.get("final_url"),
        "http_status": snapshot.get("http_status"),
        "redirect_chain": snapshot.get("redirect_chain", []),
        "accessed_at": snapshot.get("accessed_at"),
        "title": snapshot.get("title"),
        "visible_text": snapshot.get("visible_text", ""),
        "metadata": snapshot.get("metadata", {}),
        "payment_methods": (payment_summary or {}).get("payment_methods", []),
        "gateway_domains": (payment_summary or {}).get("gateway_domains", []),
        "payment_identifiers": list(
            ((payment_summary or {}).get("identifiers") or {}).keys()
        ),
        "payment_elements": snapshot.get("payment_elements", []),
        "qr_decoded": snapshot.get("qr_decoded", []),
        "html_sha256": snapshot.get("html_sha256"),
        "screenshot_sha256": snapshot.get("screenshot_sha256"),
        "screenshot_status": snapshot.get("screenshot_status"),
        "intelligence_source_refs": list(source_refs or []),
    }
    raw_bundle = json.dumps(
        bundle, sort_keys=True, ensure_ascii=False, allow_nan=False
    ).encode("utf-8")
    if len(raw_bundle) <= LIMIT:
        preserved.append(store(db, uid, "json", final_url, raw_bundle).id)

    html = snapshot.get("html")
    if isinstance(html, str) and html:
        raw_html = html.encode("utf-8")
        if len(raw_html) <= LIMIT:
            preserved.append(store(db, uid, "synthetic_html", final_url, raw_html).id)

    binaries = snapshot.get("_binary_evidence") or {}
    for idx, qr_bytes in enumerate(binaries.get("qr_pngs") or []):
        if 0 < len(qr_bytes) <= LIMIT:
            preserved.append(
                store(
                    db,
                    uid,
                    "authorized_screenshot",
                    f"{final_url}#qr-{idx}",
                    qr_bytes,
                ).id
            )
    shot = binaries.get("screenshot_png")
    if isinstance(shot, (bytes, bytearray)) and 0 < len(shot) <= LIMIT:
        preserved.append(
            store(db, uid, "authorized_screenshot", final_url, bytes(shot)).id
        )
    return preserved
