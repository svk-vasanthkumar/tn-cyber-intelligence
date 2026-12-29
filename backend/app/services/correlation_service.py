
import hashlib
import json

from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.indicator import Indicator

from app.agents.correlation_agent import CorrelationAgent

from app.services.indicator_service import (
    extract_complaint_indicators
)


agent = CorrelationAgent()


def extract_pending_complaints(
    db: Session,
    limit: int = 100
):

    complaint_ids = db.scalars(
        select(Complaint.id)
        .where(Complaint.status == "pending")
        .order_by(Complaint.id)
        .limit(limit)
    ).all()

    processed = 0
    detected = 0
    saved = 0
    duplicates = 0

    for complaint_id in complaint_ids:

        result = extract_complaint_indicators(
            db,
            complaint_id
        )

        if result is None:
            continue

        processed += 1
        detected += result["total_detected"]
        saved += result["newly_saved"]
        duplicates += result["duplicates"]

    remaining = db.scalar(
        select(func.count())
        .select_from(Complaint)
        .where(Complaint.status == "pending")
    )

    return {
        "processed_complaints": processed,
        "total_detected": detected,
        "newly_saved": saved,
        "duplicates": duplicates,
        "remaining_pending": remaining
    }


def get_correlations(
    db: Session,
    min_complaints: int = 2,
    indicator_type: str | None = None,
    complaint_id: int | None = None,
):
    shared_stmt = select(
        Indicator.indicator_type,
        Indicator.normalized_value,
    ).where(Indicator.normalized_value.is_not(None))

    if indicator_type:
        shared_stmt = shared_stmt.where(Indicator.indicator_type == indicator_type)

    if complaint_id is not None:
        mine = (
            select(Indicator.indicator_type, Indicator.normalized_value)
            .where(
                Indicator.complaint_id == complaint_id,
                Indicator.normalized_value.is_not(None),
            )
            .subquery()
        )
        shared_stmt = shared_stmt.join(
            mine,
            (Indicator.indicator_type == mine.c.indicator_type)
            & (Indicator.normalized_value == mine.c.normalized_value),
        )

    shared = (
        shared_stmt.group_by(Indicator.indicator_type, Indicator.normalized_value)
        .having(func.count(func.distinct(Indicator.complaint_id)) >= min_complaints)
        .subquery()
    )

    query = (
        select(
            Indicator.indicator_type,
            Indicator.normalized_value,
            Complaint.id.label("complaint_id"),
            Complaint.complaint_ref,
        )
        .join(
            shared,
            (Indicator.indicator_type == shared.c.indicator_type)
            & (Indicator.normalized_value == shared.c.normalized_value),
        )
        .join(Complaint, Complaint.id == Indicator.complaint_id)
    )

    rows = db.execute(query).mappings().all()

    records = [
        dict(row)
        for row in rows
    ]

    return agent.correlate(
        records,
        min_complaints
    )


def get_clusters(
    db: Session,
    min_complaints: int = 2
):

    correlations = get_correlations(
        db,
        min_complaints
    )

    clusters = agent.build_clusters(
        correlations
    )

    return {
        "total_clusters": len(clusters),
        "items": clusters
    }


def get_relationship_graph(
    db: Session,
    min_complaints: int = 2,
    limit: int = 100
):

    correlations = get_correlations(
        db,
        min_complaints
    )[:limit]

    nodes = {}
    edges = []

    for correlation in correlations:

        indicator_type = correlation["indicator_type"]
        value = correlation["normalized_value"]

        raw_key = json.dumps(
            [indicator_type, value],
            ensure_ascii=False
        )

        digest = hashlib.sha256(
            raw_key.encode("utf-8")
        ).hexdigest()

        indicator_id = f"indicator-{digest}"

        nodes[indicator_id] = {
            "id": indicator_id,
            "label": value,
            "type": indicator_type
        }

        for complaint in correlation["complaints"]:

            complaint_id = (
                f"complaint-{complaint['complaint_id']}"
            )

            nodes[complaint_id] = {
                "id": complaint_id,
                "label": complaint["complaint_ref"],
                "type": "complaint"
            }

            edges.append({
                "source": complaint_id,
                "target": indicator_id,
                "relationship": "contains_indicator"
            })

    return {
        "total_nodes": len(nodes),
        "total_edges": len(edges),
        "nodes": list(nodes.values()),
        "edges": edges
    }


def _persist_relation(
    db: Session,
    *,
    relation_type: str,
    pivot_value: str,
    source_entity: str,
    target_entity: str,
    provenance: dict,
    source: str,
    case_id: str | None = None,
) -> bool:
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert

    from app.models.intelligence import InfrastructureRelation

    a, b = sorted((source_entity, target_entity))
    if a == b:
        return False
    stmt = (
        sqlite_insert(InfrastructureRelation)
        .values(
            case_id=case_id,
            relation_type=relation_type,
            pivot_value=pivot_value,
            source_entity=a,
            target_entity=b,
            provenance=provenance,
            source=source,
        )
        .on_conflict_do_nothing(
            index_elements=[
                "relation_type",
                "pivot_value",
                "source_entity",
                "target_entity",
            ]
        )
    )
    return bool(db.execute(stmt).rowcount)


def correlate_infrastructure(
    db: Session,
    records: list[dict],
    *,
    case_id: str | None = None,
    source: str = "infrastructure_correlation",
) -> list[dict]:
    """Compute and persist B(m) infrastructure edges with provenance.

    Supports shared_ip, shared_ns, shared_cert, historical_domain_ip,
    registration_link, redirect_domain and shared_payment.
    """
    from collections import defaultdict
    from itertools import combinations

    buckets: dict[tuple[str, str], set[str]] = defaultdict(set)
    for rec in records:
        host = str(rec.get("host", "")).strip().lower()
        if not host:
            continue
        for ip in rec.get("ips", ()) or ():
            buckets[("shared_ip", str(ip))].add(host)
        for ns in rec.get("nameservers", ()) or ():
            buckets[("shared_ns", str(ns).lower())].add(host)
        cert = rec.get("cert_sha256")
        if cert:
            buckets[("shared_cert", str(cert).lower())].add(host)
        for hip in rec.get("historical_ips", ()) or ():
            buckets[("historical_domain_ip", str(hip))].add(host)
        reg = rec.get("registrar")
        if reg:
            buckets[("registration_link", str(reg).lower())].add(host)
        for abuse in rec.get("abuse_contacts", ()) or ():
            buckets[("registration_link", str(abuse).lower())].add(host)
        for redir in rec.get("redirects_to", ()) or ():
            target = str(redir).strip().lower()
            if target and target != host:
                buckets[("redirect_domain", f"{host}->{target}")].update((host, target))
        for pay in rec.get("payment_identifiers", ()) or ():
            buckets[("shared_payment", str(pay).lower())].add(host)

    edges: list[dict] = []
    for (rel_type, pivot), entities in sorted(buckets.items()):
        if len(entities) < 2:
            continue
        sorted_entities = sorted(entities)
        for src_ent, dst_ent in combinations(sorted_entities, 2):
            prov = {
                "relation_type": rel_type,
                "pivot_value": pivot,
                "entities": [src_ent, dst_ent],
                "source": source,
            }
            _persist_relation(
                db,
                relation_type=rel_type,
                pivot_value=pivot,
                source_entity=src_ent,
                target_entity=dst_ent,
                provenance=prov,
                source=source,
                case_id=case_id,
            )
            edges.append(
                {
                    "relation_type": rel_type,
                    "pivot_value": pivot,
                    "source_entity": src_ent,
                    "target_entity": dst_ent,
                    "provenance": prov,
                    "note": "Shared hosting or infrastructure alone does not establish malicious association.",
                }
            )
    db.commit()
    return edges


def list_infrastructure_relations(
    db: Session,
    *,
    relation_type: str | None = None,
    pivot_value: str | None = None,
    case_id: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> dict:
    from app.models.intelligence import InfrastructureRelation

    filters = []
    if relation_type:
        filters.append(InfrastructureRelation.relation_type == relation_type)
    if pivot_value:
        filters.append(InfrastructureRelation.pivot_value == pivot_value)
    if case_id:
        filters.append(InfrastructureRelation.case_id == case_id)
    total = (
        db.scalar(
            select(func.count()).select_from(InfrastructureRelation).where(*filters)
        )
        or 0
    )
    rows = list(
        db.scalars(
            select(InfrastructureRelation)
            .where(*filters)
            .order_by(InfrastructureRelation.id.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {"total": total, "items": rows}


def enrich_correlations_with_intelligence(db: Session, correlations: list[dict]) -> list[dict]:
    """Attach persistent IndicatorStatus and BlacklistEntry metadata to correlation items."""
    from app.services.blacklist_service import lookup_blacklist
    from app.models.intelligence import IndicatorStatus

    enriched = []
    for item in correlations:
        ind_type = item["indicator_type"]
        val = item["normalized_value"]
        st = db.scalar(
            select(IndicatorStatus).where(
                IndicatorStatus.indicator_type == ind_type,
                IndicatorStatus.normalized_value == val,
            )
        )
        bl = lookup_blacklist(db, ind_type, val)
        enriched.append(
            {
                **item,
                "intelligence_status": st.status if st else "Previously Reported",
                "blacklist_status": bl["status"],
                "previous_actions": st.previous_actions if st else [],
            }
        )
    return enriched
