import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from contextvars import ContextVar
from time import monotonic
from typing import Callable, TypedDict

from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.agents.context import Text, analyze, timeout_seconds
from app.agents.domain import Domain, analyze_domain
from app.agents.payment import KEYWORDS, Payment, analyze_payment, extract_vpas
from app.agents.website import Website, inspect_site
from app.core.database import SessionLocal
from app.models import Complaint
from app.models.workflow import Case, Step
from app.schemas.complaint import ComplaintResponse
from app.schemas.indicator import IndicatorResponse
from app.services.correlation_service import (
    correlate_infrastructure,
    enrich_correlations_with_intelligence,
    get_correlations,
)
from app.services.indicator_service import extract_complaint_indicators

log = logging.getLogger(__name__)
POOL_WORKERS = 4
pool = ThreadPoolExecutor(max_workers=POOL_WORKERS, thread_name_prefix="offline")


def _max_investigations() -> int:
    try:
        return min(8, max(1, int(os.getenv("TN_MAX_INVESTIGATIONS", "2"))))
    except ValueError:
        return 2


_RUN_SLOTS = threading.BoundedSemaphore(_max_investigations())
_TIMED_OUT_LOCK = threading.Lock()
_TIMED_OUT_WORKERS = 0
_GRAPH_LOCK = threading.Lock()
_COMPILED_GRAPH = None
_CTX: ContextVar[dict | None] = ContextVar("workflow_ctx", default=None)

AGENT_NAMES = (
    "complaint",
    "indicators",
    "correlation",
    "website",
    "domain",
    "payment",
    "context",
    "risk",
    "evidence",
    "report",
)


class Cursor(TypedDict):
    next: str


def _is_running(db: Session, uid: str) -> bool:
    status = db.scalar(select(Case.status).where(Case.id == uid))
    return status == "running"


def _submit_bounded(action: Callable, limit: float):
    global _TIMED_OUT_WORKERS
    with _TIMED_OUT_LOCK:
        if _TIMED_OUT_WORKERS >= POOL_WORKERS:
            raise TimeoutError("Executor pool saturated by timed-out tasks")
    future = pool.submit(action)
    try:
        return future.result(timeout=limit)
    except TimeoutError:
        if not future.cancel():
            with _TIMED_OUT_LOCK:
                _TIMED_OUT_WORKERS += 1

            def _release(_fut) -> None:
                global _TIMED_OUT_WORKERS
                with _TIMED_OUT_LOCK:
                    _TIMED_OUT_WORKERS = max(0, _TIMED_OUT_WORKERS - 1)

            future.add_done_callback(_release)
        raise


def _make_node(name: str) -> Callable[[Cursor], Cursor]:
    def call(cursor: Cursor) -> Cursor:
        ctx = _CTX.get()
        if ctx is None:
            return {"next": END}
        db: Session = ctx["db"]
        uid: str = ctx["uid"]
        case: Case = ctx["case"]
        state: dict = ctx["state"]
        failed: list[str] = ctx["failed"]
        action: Callable = ctx["actions"][name]
        advance: Callable[[], str] = ctx["advance"]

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
                    if attempt == 2 and not _is_running(db, uid):
                        step.status = "cancelled"
                        step.attempts = 1
                        step.elapsed_ms = int((monotonic() - start) * 1000)
                        db.commit()
                        return {"next": END}
                    try:
                        limit = timeout_seconds() + 8 if name == "context" else 18
                        value = _submit_bounded(action, limit)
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
        if name == "domain" and step.status == "completed":
            domain_items = state.get("domain") or []
            if len(domain_items) >= 2:
                infra_records = [
                    {
                        "host": item["host"],
                        "ips": list((item.get("addresses") or {}).keys()),
                        "nameservers": item.get("nameservers") or [],
                    }
                    for item in domain_items
                ]
                correlate_infrastructure(
                    db, infra_records, case_id=uid, source="workflow"
                )
        if name == "risk" and step.status == "completed":
            _integrate_step3_outputs(db, uid, case, state)
        db.commit()
        if name in failed and name in {"complaint", "indicators"}:
            return {"next": END}
        return {"next": advance()}

    return call


def _get_graph():
    global _COMPILED_GRAPH
    if _COMPILED_GRAPH is not None:
        return _COMPILED_GRAPH
    with _GRAPH_LOCK:
        if _COMPILED_GRAPH is None:
            graph = StateGraph(Cursor)
            for name in AGENT_NAMES:
                graph.add_node(name, _make_node(name))
                graph.add_conditional_edges(name, lambda c: c["next"])
            graph.add_edge(START, "complaint")
            _COMPILED_GRAPH = graph.compile()
    return _COMPILED_GRAPH


def _integrate_step3_outputs(
    db: Session, uid: str, case: Case, state: dict
) -> None:
    """Persist B(h) payment risk, C WebsiteIntelligence and B(l) ClassificationRecord inside workflow."""
    from app.models.processing import ClassificationRecord
    from app.services.blacklist_service import lookup_blacklist
    from app.services.payment_risk import get_active_payment_config, score_payment_risk
    from app.services.website_intel import create_or_update_website_intel

    comp_text = (state.get("complaint") or {}).get("description", "")
    pay_raw = state.get("payment") or {}
    pw, pt, pver = get_active_payment_config(db)
    pay_risk = score_payment_risk(
        pay_raw,
        text=comp_text,
        shared_payment_ids=pay_raw.get("shared") or [],
        weights=pw,
        thresholds=pt,
        config_version=pver,
    )
    state["payment_risk"] = pay_risk

    sites = state.get("website") or []
    domain_by_host = {
        d.get("host"): d for d in (state.get("domain") or []) if d.get("host")
    }
    wi_ids: list[str] = []
    cls_ids: list[str] = []
    ctx_info = state.get("context") or {}
    for site in sites:
        norm_url = site.get("normalized_url") or site.get("source")
        if not norm_url:
            continue
        host = (site.get("host") or "").lower()
        dom = domain_by_host.get(host) or {}
        bl = lookup_blacklist(db, "domain", host) if host else {"status": "Unknown", "matches": []}
        bl_src = bl["matches"][0]["source"] if bl.get("matches") else None
        prev_complaints = (
            bl["matches"][0].get("previous_complaints", 0) if bl.get("matches") else 0
        )
        prev_actions = (
            bl["matches"][0].get("previous_actions", []) if bl.get("matches") else []
        )
        wi = create_or_update_website_intel(
            db,
            complaint_id=case.complaint_id,
            original_url=norm_url,
            final_url=norm_url,
            case_id=uid,
            complaint_text=comp_text,
            website_title=(site.get("metadata") or {}).get("title") or "",
            website_flags=site.get("flags") or [],
            domain_flags=dom.get("flags") or [],
            domain_age_days=dom.get("age_days"),
            hosting=dom.get("hosting"),
            ip_addresses=list((dom.get("addresses") or {}).keys()),
            payment_result=pay_raw,
            blacklist_status=bl["status"],
            blacklist_source=bl_src,
            previous_complaints=prev_complaints,
            previous_actions=prev_actions,
            evidence_ids=list(state.get("input_evidence") or []),
            use_local_llm=False,
        )
        wi_ids.append(wi.id)
        cls_row = ClassificationRecord(
            case_id=uid,
            website_intel_id=wi.id,
            target_url_or_handle=norm_url,
            ai_category=wi.fraud_type,
            ai_subcategories=[],
            ai_confidence=None,
            ai_confidence_source="none",
            ai_mode=ctx_info.get("mode", "deterministic"),
            ai_rationale=(ctx_info.get("suggestion") or {}).get("summary", "")[:400],
            final_category=wi.fraud_type,
            final_website_type=wi.website_type,
            created_by=case.created_by,
        )
        db.add(cls_row)
        db.flush()
        cls_ids.append(cls_row.id)
    state["website_intel_ids"] = wi_ids
    state["classification_ids"] = cls_ids
    case.result = dict(state, failed_agents=list(case.result.get("failed_agents", [])))


def recover_interrupted(db: Session) -> int:
    """Mark stale running investigations left over from an unclean shutdown as failed."""
    stale = list(db.scalars(select(Case).where(Case.status == "running")))
    for case in stale:
        result = dict(case.result or {})
        failed = list(result.get("failed_agents", []))
        if "interrupted" not in failed:
            failed.append("interrupted")
        result["failed_agents"] = failed
        result["interrupted"] = True
        case.result = result
        case.status = "failed"
    if stale:
        db.commit()
        log.warning("recovered_interrupted_cases count=%d", len(stale))
    return len(stale)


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
    snapshots: dict[str, str] = {}
    records: dict[str, Domain] = {}
    for f in fixtures:
        if not intact(f):
            db.expire(f, ["content"])
            raise ValueError("Invalid input artifact")
        if f.kind == "synthetic_html":
            snapshots[f.source] = f.content.decode()
        elif f.kind == "domain_input":
            records[f.source] = Domain.model_validate_json(f.content)
        db.expire(f, ["content"])
    state["input_evidence"] = [f.id for f in fixtures]
    failed: list[str] = []

    def complaint() -> dict:
        row = ComplaintResponse.model_validate(db.get(Complaint, cid))
        return row.model_dump(mode="json")

    def indicators() -> list:
        rows = extract_complaint_indicators(db, cid)["indicators"]
        return [
            IndicatorResponse.model_validate(i).model_dump(mode="json") for i in rows
        ]

    def links() -> list:
        groups = get_correlations(db, complaint_id=cid)
        return enrich_correlations_with_intelligence(db, groups)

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

    def _website_payment_signals() -> tuple[list[str], list[str]]:
        forms = [
            w["normalized_url"]
            for w in state.get("website", [])
            if "payment_form" in w.get("flags", [])
        ]
        snapshot_chunks = [
            snapshots[u] for u in values("url")[:50] if u in snapshots
        ]
        return forms, snapshot_chunks

    def payment() -> dict:
        forms, snapshot_chunks = _website_payment_signals()
        site_url = next((u for u in values("url")[:50] if u in snapshots), None)
        html_joined = "\n".join(snapshot_chunks)[:250000] if snapshot_chunks else None
        result = analyze_payment(
            Payment(text=text(), site_url=site_url, html=html_joined)
        ).model_dump(mode="json")
        shared = [
            x["normalized_value"]
            for x in state.get("correlation", [])
            if x["indicator_type"] in ("upi", "bitcoin_candidate", "ethereum_candidate")
        ]
        result["shared"] = shared
        result["website_payment_forms"] = forms
        if shared:
            result["flags"].append("shared_payment")
        if forms and "website_payment_form" not in result["flags"]:
            result["flags"].append("website_payment_form")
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
    queue = list(AGENT_NAMES[1:])

    def advance() -> str:
        while queue:
            name = queue.pop(0)
            if name == "website" and not values("url"):
                continue
            if name == "domain" and not values("domain", "ip_address"):
                continue
            if name == "payment":
                forms, snapshot_chunks = _website_payment_signals()
                has_snapshot_pay = any(
                    KEYWORDS.search(s) or ("@" in s and extract_vpas(s))
                    for s in snapshot_chunks
                )
                if not (
                    values("upi", "bitcoin_candidate", "ethereum_candidate")
                    or KEYWORDS.search(text())
                    or forms
                    or has_snapshot_pay
                ):
                    continue
            if name in ("website", "domain"):
                kinds = ("url",) if name == "website" else ("domain", "ip_address")
                if len(values(*kinds)) > 50:
                    failed.append(name + "_limit")
            return name
        return END

    token = _CTX.set(
        {
            "db": db,
            "uid": uid,
            "case": case,
            "state": state,
            "failed": failed,
            "actions": actions,
            "advance": advance,
        }
    )
    try:
        with tracing_context(enabled=False):
            _get_graph().invoke({"next": "complaint"})
    finally:
        _CTX.reset(token)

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
    while not _RUN_SLOTS.acquire(timeout=0.5):
        with SessionLocal() as check_db:
            if check_db.scalar(select(Case.status).where(Case.id == uid)) != "queued":
                return
    try:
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
    finally:
        _RUN_SLOTS.release()
