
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
    indicator_type: str | None = None
):

    query = (
        select(
            Indicator.indicator_type,
            Indicator.normalized_value,
            Complaint.id.label("complaint_id"),
            Complaint.complaint_ref
        )
        .join(
            Complaint,
            Complaint.id == Indicator.complaint_id
        )
        .where(
            Indicator.normalized_value.is_not(None)
        )
    )

    if indicator_type:
        query = query.where(
            Indicator.indicator_type == indicator_type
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
