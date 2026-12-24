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
