"""Processing APIs for B(h)-B(l), B(o), and consolidated record C."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import access
from app.models import Complaint
from app.models.processing import (
    ClassificationRecord,
    DraftNotice,
    NoticeTemplate,
    ReviewAction,
    ScoringConfig,
    WebsiteIntelligence,
)
from app.models.workflow import Audit, Case
from app.services.classification import (
    TAXONOMY,
    classify_entity,
    list_categories,
    register_category,
)
from app.services.notices import (
    build_notice_docx,
    build_notice_pdf,
    create_draft_notice,
    ensure_default_templates,
)
from app.services.website_intel import (
    EXPORT_FIELDS,
    create_or_update_website_intel,
    export_records_bytes,
    list_website_intel,
)

router = APIRouter(prefix="/processing", tags=["Intelligence Processing"])


class ScoringConfigIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version_tag: str = Field(min_length=3, max_length=80)
    scope: Literal["payment", "website"]
    weights: dict[str, int]
    thresholds: list[int] = Field(min_length=3, max_length=3)
    activate: bool = True
    notes: str | None = Field(default=None, max_length=1000)


class ScoringConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    version_tag: str
    scope: str
    weights: dict
    thresholds: list
    active: bool
    notes: str | None
    created_by: str | None
    created_at: datetime


class CategoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=2, max_length=60)
    label: str = Field(min_length=2, max_length=120)
    website_type: str | None = Field(default=None, max_length=80)


class ClassificationCreateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target_url_or_handle: str = Field(min_length=1, max_length=2048)
    case_id: str | None = Field(default=None, max_length=64)
    website_intel_id: str | None = Field(default=None, max_length=64)
    complaint_text: str = Field(default="", max_length=50000)
    website_title: str = Field(default="", max_length=500)
    website_text: str = Field(default="", max_length=20000)
    website_flags: list[str] = Field(default_factory=list, max_length=50)
    domain_flags: list[str] = Field(default_factory=list, max_length=50)
    payment_methods: list[str] = Field(default_factory=list, max_length=30)
    payment_red_flags: list[str] = Field(default_factory=list, max_length=30)
    blacklist_status: str = Field(default="Unknown", max_length=40)
    use_local_llm: bool = False


class ClassificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    case_id: str | None
    website_intel_id: str | None
    target_url_or_handle: str
    ai_category: str
    ai_subcategories: list
    ai_confidence: float | None
    ai_confidence_source: str
    ai_mode: str
    ai_rationale: str
    final_category: str
    final_website_type: str
    verification_status: str
    is_verified: bool
    created_by: str | None
    created_at: datetime
    updated_at: datetime


class VerifyClassificationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal[
        "accepted",
        "rejected",
        "modified",
        "further_examination",
        "benign_false_positive",
    ]
    selected_category: str | None = Field(default=None, max_length=80)
    remarks: str = Field(min_length=3, max_length=2000)
    evidence_refs: list[str] = Field(default_factory=list, max_length=50)
    red_flag_verdicts: dict[str, Literal["confirmed", "rejected", "uncertain"]] = Field(
        default_factory=dict
    )
    approve_enforcement_recommendation: bool = False


class WebsiteIntelIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    complaint_id: int = Field(gt=0)
    original_url: str = Field(min_length=1, max_length=4096)
    final_url: str | None = Field(default=None, max_length=4096)
    case_id: str | None = Field(default=None, max_length=64)
    complaint_text: str = Field(default="", max_length=50000)
    website_title: str = Field(default="", max_length=500)
    website_text: str = Field(default="", max_length=20000)
    website_flags: list[str] = Field(default_factory=list, max_length=50)
    domain_flags: list[str] = Field(default_factory=list, max_length=50)
    domain_age_days: int | None = Field(default=None, ge=0)
    hosting: str | None = Field(default=None, max_length=200)
    ip_addresses: list[str] = Field(default_factory=list, max_length=50)
    payment_result: dict = Field(default_factory=dict)
    blacklist_status: str = Field(default="Unknown", max_length=40)
    blacklist_source: str | None = Field(default=None, max_length=150)
    previous_complaints: int = Field(default=0, ge=0)
    previous_actions: list[str] = Field(default_factory=list, max_length=50)
    lookalike_count: int = Field(default=0, ge=0)
    redirect_count: int = Field(default=0, ge=0)
    infra_relation_types: list[str] = Field(default_factory=list, max_length=20)
    evidence_ids: list[str] = Field(default_factory=list, max_length=50)
    use_local_llm: bool = False


class WebsiteIntelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    complaint_id: int
    case_id: str | None
    original_url: str
    final_url: str | None
    domain: str
    website_type: str
    fraud_type: str
    blacklist_status: str
    blacklist_source: str | None
    domain_age_days: int | None
    hosting: str | None
    ip_addresses: list
    payment_mode: list
    gateway_domains: list
    anonymous_transfer: bool
    suspicious_payment: bool
    payment_red_flags: list
    website_red_flags: list
    payment_risk_pct: float
    weighted_risk_score: float
    red_flag_count: int
    applicable_criteria: int
    red_flag_pct: float
    risk_level: str
    scoring_config_version: str | None
    ai_confidence: float | None
    evidence_available: bool
    evidence_ids: list
    verification_status: str
    reviewer_remarks: str | None
    recommended_action: str
    evidence_captured_at: datetime | None
    created_at: datetime
    updated_at: datetime


class NoticeTemplateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=3, max_length=60)
    name: str = Field(min_length=3, max_length=150)
    category: str = Field(default="general", max_length=80)
    subject_template: str = Field(min_length=5, max_length=500)
    body_template: str = Field(min_length=10, max_length=10000)
    legal_disclaimer: str = Field(
        default="SAMPLE DRAFT TEMPLATE — NOT LEGALLY APPROVED.", max_length=1000
    )


class DraftNoticeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    classification_id: str = Field(min_length=1, max_length=64)
    template_code: str = Field(default="sample_phishing_79_3b", max_length=60)
    reviewer_remarks: str | None = Field(default=None, max_length=2000)
    evidence_refs: list[str] = Field(default_factory=list, max_length=50)


class DraftNoticeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    draft_ref: str
    classification_id: str
    website_intel_id: str | None
    template_code: str
    target_url_or_handle: str
    approved_category: str
    evidence_refs: list
    reviewer_remarks: str
    rendered_text: str
    status: str
    created_by: str | None
    created_at: datetime


# --- Scoring configs (Admin only) ---
@router.post("/scoring-configs", status_code=201)
@access()
def create_scoring_config(
    data: ScoringConfigIn, request: Request, db: Session = Depends(get_db)
) -> ScoringConfigOut:
    t = data.thresholds
    if not (0 < t[0] < t[1] < t[2] <= 100):
        raise HTTPException(422, "Invalid thresholds (expected 0 < t0 < t1 < t2 <= 100)")
    if any(not (0 <= v <= 100) for v in data.weights.values()):
        raise HTTPException(422, "Weights must be between 0 and 100")
    if data.activate:
        db.execute(
            update(ScoringConfig)
            .where(ScoringConfig.scope == data.scope)
            .values(active=False)
        )
    row = ScoringConfig(
        version_tag=data.version_tag,
        scope=data.scope,
        weights=data.weights,
        thresholds=data.thresholds,
        active=data.activate,
        notes=data.notes,
        created_by=request.state.actor,
    )
    db.add(row)
    try:
        db.add(Audit(actor=request.state.actor, action="scoring_config_created", target=data.version_tag))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Scoring config version already exists") from None
    db.refresh(row)
    return ScoringConfigOut.model_validate(row)


@router.get("/scoring-configs")
def list_scoring_configs(
    scope: Literal["payment", "website"] | None = None,
    db: Session = Depends(get_db),
) -> list[ScoringConfigOut]:
    q = select(ScoringConfig).order_by(ScoringConfig.id.desc())
    if scope:
        q = q.where(ScoringConfig.scope == scope)
    return [ScoringConfigOut.model_validate(r) for r in db.scalars(q)]


# --- Extensible classification taxonomy ---
@router.get("/taxonomy")
def taxonomy_list() -> list[dict[str, str]]:
    return list_categories()


@router.post("/taxonomy", status_code=201)
@access()
def taxonomy_add(data: CategoryIn, request: Request, db: Session = Depends(get_db)) -> dict:
    try:
        register_category(data.code, data.label, data.website_type)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    db.add(Audit(actor=request.state.actor, action="taxonomy_added", target=data.code))
    db.commit()
    return {"registered": data.code, "count": len(TAXONOMY)}


# --- Classifications & B(l) human verification ---
@router.post("/classifications", status_code=201)
def create_classification(
    data: ClassificationCreateIn, request: Request, db: Session = Depends(get_db)
) -> ClassificationOut:
    out = classify_entity(
        complaint_text=data.complaint_text,
        website_title=data.website_title,
        website_text=data.website_text,
        website_flags=data.website_flags,
        domain_flags=data.domain_flags,
        payment_methods=data.payment_methods,
        payment_red_flags=data.payment_red_flags,
        blacklist_status=data.blacklist_status,
        use_local_llm=data.use_local_llm,
    )
    row = ClassificationRecord(
        case_id=data.case_id,
        website_intel_id=data.website_intel_id,
        target_url_or_handle=data.target_url_or_handle,
        ai_category=out["category"],
        ai_subcategories=out["subcategories"],
        ai_confidence=out["ai_confidence"],
        ai_confidence_source=out["ai_confidence_source"],
        ai_mode=out["ai_mode"],
        ai_rationale=out["rationale"],
        final_category=out["category"],
        final_website_type=out["website_type"],
        created_by=request.state.actor,
    )
    db.add(row)
    db.add(Audit(actor=request.state.actor, action="classification_created", target=data.target_url_or_handle[:100]))
    db.commit()
    db.refresh(row)
    return ClassificationOut.model_validate(row)


@router.get("/classifications")
def list_classifications(
    verification_status: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    filters = []
    if verification_status:
        filters.append(ClassificationRecord.verification_status == verification_status)
    total = db.scalar(select(func.count()).select_from(ClassificationRecord).where(*filters)) or 0
    rows = list(
        db.scalars(
            select(ClassificationRecord)
            .where(*filters)
            .order_by(ClassificationRecord.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [ClassificationOut.model_validate(r).model_dump(mode="json") for r in rows],
    }


@router.get("/classifications/{cid}")
def classification_detail(cid: str, db: Session = Depends(get_db)) -> dict:
    row = db.get(ClassificationRecord, cid)
    if not row:
        raise HTTPException(404, "Classification record not found")
    history = list(
        db.scalars(
            select(ReviewAction)
            .where(ReviewAction.classification_id == cid)
            .order_by(ReviewAction.id.desc())
        )
    )
    return {
        **ClassificationOut.model_validate(row).model_dump(mode="json"),
        "review_history": [
            {
                "id": h.id,
                "actor": h.actor,
                "decision": h.decision,
                "selected_category": h.selected_category,
                "remarks": h.remarks,
                "evidence_refs": h.evidence_refs,
                "red_flag_verdicts": h.red_flag_verdicts,
                "enforcement_approved": h.enforcement_approved,
                "created_at": h.created_at.isoformat(),
            }
            for h in history
        ],
    }


@router.post("/classifications/{cid}/verify")
@access("reviewer")
def verify_classification(
    cid: str,
    data: VerifyClassificationIn,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    row = db.get(ClassificationRecord, cid)
    if not row:
        raise HTTPException(404, "Classification record not found")
    # Independent review enforcement: creator cannot verify their own classification
    if row.created_by and row.created_by == request.state.actor:
        raise HTTPException(403, "Independent reviewer required")

    final_cat = row.ai_category
    if data.decision == "modified":
        if not data.selected_category or data.selected_category not in TAXONOMY:
            raise HTTPException(422, "Valid selected_category required when modifying")
        final_cat = data.selected_category
    elif data.decision == "benign_false_positive":
        final_cat = "benign_legitimate"

    row.final_category = final_cat
    row.final_website_type = TAXONOMY.get(final_cat, TAXONOMY["suspicious_undetermined"])["website_type"]
    row.verification_status = data.decision
    row.is_verified = data.decision in ("accepted", "modified", "benign_false_positive")

    # Never allow enforcement approval unless human verified & non-benign
    enforcement_ok = bool(
        data.approve_enforcement_recommendation
        and row.is_verified
        and data.decision in ("accepted", "modified")
    )
    action = ReviewAction(
        classification_id=row.id,
        case_id=row.case_id,
        actor=request.state.actor,
        decision=data.decision,
        selected_category=final_cat,
        remarks=data.remarks,
        evidence_refs=data.evidence_refs,
        red_flag_verdicts=data.red_flag_verdicts,
        enforcement_approved=enforcement_ok,
    )
    db.add(action)
    if row.website_intel_id:
        wi = db.get(WebsiteIntelligence, row.website_intel_id)
        if wi:
            wi.verification_status = data.decision
            wi.fraud_type = final_cat
            wi.reviewer_remarks = data.remarks
    db.add(Audit(actor=request.state.actor, action=f"verify_{data.decision}", target=row.id))
    db.commit()
    return {
        "classification": ClassificationOut.model_validate(row).model_dump(mode="json"),
        "enforcement_approved": enforcement_ok,
        "action_id": action.id,
    }


# --- Consolidated website intelligence record (C) ---
@router.post("/website-intel", status_code=201)
def upsert_website_intel(
    data: WebsiteIntelIn, request: Request, db: Session = Depends(get_db)
) -> WebsiteIntelOut:
    complaint = db.get(Complaint, data.complaint_id)
    if not complaint:
        raise HTTPException(404, "Complaint not found")
    if data.case_id and not db.get(Case, data.case_id):
        raise HTTPException(404, "Investigation not found")
    rec = create_or_update_website_intel(
        db,
        complaint_id=data.complaint_id,
        original_url=data.original_url,
        final_url=data.final_url,
        case_id=data.case_id,
        complaint_text=data.complaint_text or complaint.description,
        website_title=data.website_title,
        website_text=data.website_text,
        website_flags=data.website_flags,
        domain_flags=data.domain_flags,
        domain_age_days=data.domain_age_days,
        hosting=data.hosting,
        ip_addresses=data.ip_addresses,
        payment_result=data.payment_result,
        blacklist_status=data.blacklist_status,
        blacklist_source=data.blacklist_source,
        previous_complaints=data.previous_complaints,
        previous_actions=data.previous_actions,
        lookalike_count=data.lookalike_count,
        redirect_count=data.redirect_count,
        infra_relation_types=data.infra_relation_types,
        evidence_ids=data.evidence_ids,
        use_local_llm=data.use_local_llm,
    )
    db.add(Audit(actor=request.state.actor, action="website_intel_saved", target=rec.id))
    db.commit()
    return WebsiteIntelOut.model_validate(rec)


@router.get("/website-intel")
def website_intel_list(
    complaint_id: int | None = Query(default=None, gt=0),
    domain: str | None = None,
    risk_level: str | None = None,
    verification_status: str | None = None,
    blacklist_status: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    page = list_website_intel(
        db,
        complaint_id=complaint_id,
        domain=domain,
        risk_level=risk_level,
        verification_status=verification_status,
        blacklist_status=blacklist_status,
        skip=skip,
        limit=limit,
    )
    return {
        "total": page["total"],
        "items": [
            WebsiteIntelOut.model_validate(r).model_dump(mode="json")
            for r in page["items"]
        ],
    }


@router.get("/website-intel/export")
def website_intel_export(
    format: Literal["csv", "xlsx", "json"] = "csv",
    risk_level: str | None = None,
    verification_status: str | None = None,
    db: Session = Depends(get_db),
) -> Response:
    page = list_website_intel(
        db,
        risk_level=risk_level,
        verification_status=verification_status,
        skip=0,
        limit=5000,
    )
    rows = [
        {k: getattr(item, k) for k in EXPORT_FIELDS}
        for item in page["items"]
    ]
    if format == "json":
        return Response(
            json.dumps(rows, default=str, ensure_ascii=False),
            media_type="application/json",
            headers={
                "Content-Disposition": 'attachment; filename="website_intelligence.json"',
                "X-Content-Type-Options": "nosniff",
            },
        )
    content, media, ext = export_records_bytes(rows, format)
    return Response(
        content,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="website_intelligence.{ext}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/website-intel/{wid}")
def website_intel_detail(wid: str, db: Session = Depends(get_db)) -> WebsiteIntelOut:
    rec = db.get(WebsiteIntelligence, wid)
    if not rec:
        raise HTTPException(404, "Website intelligence record not found")
    return WebsiteIntelOut.model_validate(rec)


# --- Draft Section 79(3)(b) notices B(o) ---
@router.post("/notice-templates", status_code=201)
@access()
def notice_template_create(
    data: NoticeTemplateIn, request: Request, db: Session = Depends(get_db)
) -> dict:
    row = NoticeTemplate(created_by=request.state.actor, **data.model_dump())
    db.add(row)
    try:
        db.add(Audit(actor=request.state.actor, action="notice_template_created", target=data.code))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Notice template code already exists") from None
    return {"id": row.id, "code": row.code, "name": row.name}


@router.get("/notice-templates")
def notice_template_list(db: Session = Depends(get_db)) -> list[dict]:
    ensure_default_templates(db)
    rows = list(db.scalars(select(NoticeTemplate).where(NoticeTemplate.active.is_(True))))
    return [
        {
            "id": r.id,
            "code": r.code,
            "name": r.name,
            "category": r.category,
            "legal_disclaimer": r.legal_disclaimer,
        }
        for r in rows
    ]


@router.post("/notices/draft", status_code=201)
@access("investigator", "reviewer")
def notice_draft_create(
    data: DraftNoticeIn, request: Request, db: Session = Depends(get_db)
) -> DraftNoticeOut:
    try:
        notice = create_draft_notice(
            db,
            classification_id=data.classification_id,
            template_code=data.template_code,
            actor=request.state.actor,
            reviewer_remarks=data.reviewer_remarks,
            evidence_refs=data.evidence_refs,
        )
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(409, str(exc)) from exc
    db.add(Audit(actor=request.state.actor, action="draft_notice_created", target=notice.draft_ref))
    db.commit()
    return DraftNoticeOut.model_validate(notice)


@router.get("/notices")
def notice_list(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    total = db.scalar(select(func.count()).select_from(DraftNotice)) or 0
    rows = list(
        db.scalars(
            select(DraftNotice)
            .order_by(DraftNotice.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
    )
    return {
        "total": total,
        "items": [DraftNoticeOut.model_validate(r).model_dump(mode="json") for r in rows],
    }


@router.get("/notices/{nid}/docx")
def notice_docx(nid: str, request: Request, db: Session = Depends(get_db)) -> Response:
    notice = db.get(DraftNotice, nid)
    if not notice:
        raise HTTPException(404, "Draft notice not found")
    data = build_notice_docx(notice)
    db.add(Audit(actor=request.state.actor, action="draft_notice_docx", target=notice.draft_ref))
    db.commit()
    return Response(
        data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="{notice.draft_ref}.docx"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/notices/{nid}/pdf")
def notice_pdf(nid: str, request: Request, db: Session = Depends(get_db)) -> Response:
    notice = db.get(DraftNotice, nid)
    if not notice:
        raise HTTPException(404, "Draft notice not found")
    data = build_notice_pdf(notice)
    db.add(Audit(actor=request.state.actor, action="draft_notice_pdf", target=notice.draft_ref))
    db.commit()
    return Response(
        data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{notice.draft_ref}.pdf"',
            "X-Content-Type-Options": "nosniff",
        },
    )
