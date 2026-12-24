import logging
from concurrent.futures import ThreadPoolExecutor
from time import monotonic
from typing import Callable, TypedDict

from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.agents.context import Text, analyze, timeout_seconds
from app.agents.domain import Domain, analyze_domain
from app.agents.payment import KEYWORDS, Payment, analyze_payment
from app.agents.website import Website, inspect_site
from app.core.database import SessionLocal
from app.models import Complaint
from app.models.workflow import Case, Step
from app.schemas.complaint import ComplaintResponse
from app.schemas.indicator import IndicatorResponse
from app.services.correlation_service import get_correlations
from app.services.indicator_service import extract_complaint_indicators

log = logging.getLogger(__name__)
pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="offline")


class Cursor(TypedDict):
    next: str


def execute(db: Session, uid: str) -> None:
    if not db.execute(
        update(Case)
        .where(Case.id == uid, Case.status == "queued")
        .values(status="running")
    ).rowcount:
        db.rollback()
        return
    db.commit()
    case = db.get(Case, uid)
    cid = case.complaint_id
    from app.services.evidence import intact, manifest

    state = dict(case.result)
    fixtures = manifest(db, uid)
    if any(not intact(f) for f in fixtures):
        raise ValueError("Invalid input artifact")
    snapshots = {
        f.source: f.content.decode() for f in fixtures if f.kind == "synthetic_html"
    }
    records = {
        f.source: Domain.model_validate_json(f.content)
        for f in fixtures
        if f.kind == "domain_input"
    }
    state["input_evidence"] = [f.id for f in fixtures]
    failed = []

    def complaint() -> dict:
        row = ComplaintResponse.model_validate(db.get(Complaint, cid))
        return row.model_dump(mode="json")

    def indicators() -> list:
        rows = extract_complaint_indicators(db, cid)["indicators"]
        return [
            IndicatorResponse.model_validate(i).model_dump(mode="json") for i in rows
        ]

    def links() -> list:
        return [
            g
            for g in get_correlations(db)
            if any(c["complaint_id"] == cid for c in g["complaints"])
        ]

    def values(*kinds: str) -> list[str]:
        return [x["value"] for x in state["indicators"] if x["indicator_type"] in kinds]

    def text() -> str:
        return state["complaint"]["description"]

    def websites() -> list:
        return [
            inspect_site(Website(url=u, html=snapshots.get(u))).model_dump(mode="json")
            for u in values("url")[:50]
        ]

    def domains() -> list:
        return [
            analyze_domain(records.get(h) or Domain(host=h)).model_dump(mode="json")
            for h in values("domain", "ip_address")[:50]
        ]

    def payment() -> dict:
        result = analyze_payment(Payment(text=text())).model_dump(mode="json")
        shared = [
            x["normalized_value"]
            for x in state.get("correlation", [])
            if x["indicator_type"] in ("upi", "bitcoin_candidate", "ethereum_candidate")
        ]
        result["shared"] = shared
        if shared:
            result["flags"].append("shared_payment")
        return result

    actions = {
        "complaint": complaint,
        "indicators": indicators,
        "correlation": links,
        "website": websites,
        "domain": domains,
        "payment": payment,
        "context": lambda: analyze(Text(text=text())).model_dump(mode="json"),
    }
    from app.agents.risk import assess

    actions["risk"] = lambda: assess(db, uid, state)
    from app.services.evidence import collect

    actions["evidence"] = lambda: collect(db, uid, state)
    from app.services.reports import summarize

    actions["report"] = lambda: summarize(db, uid, state)
    queue = list(actions)

    def advance() -> str:
        while queue:
            name = queue.pop(0)
            if name == "website" and not values("url"):
                continue
            if name == "domain" and not values("domain", "ip_address"):
                continue
            if name == "payment" and not (
                values("upi", "bitcoin_candidate", "ethereum_candidate")
                or KEYWORDS.search(text())
            ):
                continue
            if name in ("website", "domain"):
                kinds = ("url",) if name == "website" else ("domain", "ip_address")
                if len(values(*kinds)) > 50:
                    failed.append(name + "_limit")
            return name
        return END

    def node(name: str, action: Callable) -> Callable:
        def call(cursor: Cursor) -> Cursor:
            db.expire_all()
            if case.status != "running":
                return {"next": END}
            step = Step(case_id=uid, name=name, status="running")
            db.add(step)
            db.commit()
            start = monotonic()
            attempt = 1
            try:
                if name in {"context", "website", "domain", "payment"}:
                    for attempt in (1, 2):
                        try:
                            limit = timeout_seconds() + 8 if name == "context" else 18
                            value = pool.submit(action).result(timeout=limit)
                            break
                        except ConnectionError:
                            if attempt == 2:
                                raise
                else:
                    value = action()
                state[name] = value
                step.status = "completed"
            except Exception as exc:
                db.rollback()
                step.status = "timeout" if isinstance(exc, TimeoutError) else "failed"
                failed.append(name)
                log.warning(
                    "agent_failure case=%s agent=%s type=%s",
                    uid,
                    name,
                    type(exc).__name__,
                )
            step.attempts = attempt
            step.elapsed_ms = int((monotonic() - start) * 1000)
            case.result = dict(state, failed_agents=failed.copy())
            db.commit()
            if name in failed and name in {"complaint", "indicators"}:
                return {"next": END}
            return {"next": advance()}

        return call

    graph = StateGraph(Cursor)
    for name, action in actions.items():
        graph.add_node(name, node(name, action))
        graph.add_conditional_edges(name, lambda c: c["next"])
    graph.add_edge(START, advance())
    with tracing_context(enabled=False):
        graph.compile().invoke({"next": "complaint"})
    status = (
        "failed"
        if {"complaint", "indicators"} & set(failed)
        else ("partial" if failed else "completed")
    )
    db.execute(
        update(Case)
        .where(Case.id == uid, Case.status == "running")
        .values(status=status)
    )
    db.commit()


def run(uid: str) -> None:
    with SessionLocal() as db:
        try:
            execute(db, uid)
        except Exception as exc:
            db.rollback()
            log.error("workflow_failure case=%s type=%s", uid, type(exc).__name__)
            db.execute(
                update(Case)
                .where(Case.id == uid, Case.status.in_(["running", "queued"]))
                .values(status="failed")
            )
            db.commit()
