"""Draft Section 79(3)(b) notice templates and DOCX/PDF exporters (Requirement B(o)).

All generated notices are strictly marked as DRAFTS requiring legal and authorised
officer approval. Only human-verified classifications (excluding benign) are accepted.
No notices are ever sent automatically and no enforcement actions are performed.
"""

from __future__ import annotations

import io
import secrets
import threading
import zipfile
from datetime import UTC, datetime
from xml.sax.saxutils import escape

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.processing import ClassificationRecord, DraftNotice, NoticeTemplate
from app.services.reports import pdf as render_pdf

DEFAULT_DISCLAIMER = (
    "DRAFT ONLY — REQUIRES LEGAL COUNSEL AND AUTHORISED OFFICER APPROVAL. "
    "Sample template is not legally approved. No notice has been sent or enforced."
)

SAMPLE_TEMPLATES: dict[str, dict[str, str]] = {
    "sample_phishing_79_3b": {
        "name": "Sample Phishing/Fraud Draft (Not Legally Approved)",
        "category": "phishing",
        "subject_template": "DRAFT Section 79(3)(b) Review Reference: {draft_ref} — {target}",
        "body_template": (
            "{disclaimer}\n\n"
            "Draft Reference: {draft_ref}\n"
            "Generated (UTC): {generated_utc}\n"
            "Target URL / Handle: {target}\n"
            "Human-Verified Classification: {category}\n"
            "Supporting Evidence References: {evidence_refs}\n"
            "Reviewer Remarks: {remarks}\n\n"
            "Justification Summary (to be finalized by authorised legal officer):\n"
            "The verified digital indicator listed above has been reviewed under the "
            "assigned category. This placeholder draft requires statutory verification "
            "and formal sign-off before any outward transmission."
        ),
        "legal_disclaimer": DEFAULT_DISCLAIMER,
    },
    "sample_general_79_3b": {
        "name": "Sample General Draft Notice (Not Legally Approved)",
        "category": "general",
        "subject_template": "DRAFT Section 79(3)(b) Review Reference: {draft_ref}",
        "body_template": (
            "{disclaimer}\n\n"
            "Draft Reference: {draft_ref}\n"
            "Generated (UTC): {generated_utc}\n"
            "Target URL / Handle: {target}\n"
            "Human-Verified Classification: {category}\n"
            "Supporting Evidence References: {evidence_refs}\n"
            "Reviewer Remarks: {remarks}\n\n"
            "Place approved statutory text and authorised signatory details here prior to issuance."
        ),
        "legal_disclaimer": DEFAULT_DISCLAIMER,
    },
}


_TEMPLATES_LOCK = threading.Lock()


def ensure_default_templates(db: Session) -> None:
    """Idempotently seed sample notice templates without racing concurrent callers."""
    with _TEMPLATES_LOCK:
        dialect = db.bind.dialect.name if db.bind is not None else ""
        if dialect == "sqlite":
            changed = False
            for code, meta in SAMPLE_TEMPLATES.items():
                stmt = (
                    sqlite_insert(NoticeTemplate)
                    .values(code=code, created_by="system_sample", **meta)
                    .on_conflict_do_nothing(index_elements=["code"])
                )
                res = db.execute(stmt)
                if res.rowcount:
                    changed = True
            if changed:
                db.commit()
            return

        changed = False
        for code, meta in SAMPLE_TEMPLATES.items():
            if not db.scalar(select(NoticeTemplate).where(NoticeTemplate.code == code)):
                try:
                    with db.begin_nested():
                        db.add(NoticeTemplate(code=code, created_by="system_sample", **meta))
                        db.flush()
                    changed = True
                except IntegrityError:
                    pass
        if changed:
            db.commit()


def create_draft_notice(
    db: Session,
    *,
    classification_id: str,
    template_code: str,
    actor: str,
    reviewer_remarks: str | None = None,
    evidence_refs: list[str] | None = None,
) -> DraftNotice:
    ensure_default_templates(db)
    cls = db.get(ClassificationRecord, classification_id)
    if cls is None:
        raise LookupError("Classification record not found")
    if not cls.is_verified or cls.verification_status not in ("accepted", "modified"):
        raise PermissionError(
            "Only human-verified (accepted or modified) classifications may generate draft notices"
        )
    if cls.final_category == "benign_legitimate":
        raise PermissionError(
            "Cannot generate a draft notice for a benign or legitimate classification"
        )

    tpl = db.scalar(
        select(NoticeTemplate).where(
            NoticeTemplate.code == template_code, NoticeTemplate.active.is_(True)
        )
    )
    if tpl is None:
        raise LookupError("Notice template not found")

    now_utc = datetime.now(UTC)
    draft_ref = f"TNCI-DRAFT-{now_utc.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    ev_list = list(evidence_refs or [])
    remarks = reviewer_remarks or ""
    rendered = tpl.body_template.format(
        disclaimer=tpl.legal_disclaimer,
        draft_ref=draft_ref,
        generated_utc=now_utc.isoformat(),
        target=cls.target_url_or_handle,
        category=cls.final_category,
        evidence_refs=", ".join(ev_list) if ev_list else "None attached",
        remarks=remarks or "None provided",
    )
    notice = DraftNotice(
        draft_ref=draft_ref,
        classification_id=cls.id,
        website_intel_id=cls.website_intel_id,
        template_code=tpl.code,
        target_url_or_handle=cls.target_url_or_handle,
        approved_category=cls.final_category,
        evidence_refs=ev_list,
        reviewer_remarks=remarks,
        rendered_text=rendered,
        status="draft_requires_legal_approval",
        created_by=actor,
    )
    db.add(notice)
    db.commit()
    db.refresh(notice)
    return notice


def build_notice_docx(notice: DraftNotice) -> bytes:
    """Build a valid minimal OOXML .docx using Python stdlib only (no python-docx required)."""
    paragraphs = [
        f"DRAFT SECTION 79(3)(b) NOTICE — {notice.draft_ref}",
        DEFAULT_DISCLAIMER,
        "",
    ] + notice.rendered_text.splitlines()

    body_xml_parts = []
    for line in paragraphs:
        escaped = escape(line)
        body_xml_parts.append(
            f'<w:p><w:r><w:t xml:space="preserve">{escaped}</w:t></w:r></w:p>'
        )
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        + "".join(body_xml_parts)
        + "<w:sectPr/></w:body></w:document>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/></Relationships>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types.encode("utf-8"))
        zf.writestr("_rels/.rels", rels.encode("utf-8"))
        zf.writestr("word/document.xml", document_xml.encode("utf-8"))
    return buf.getvalue()


def build_notice_pdf(notice: DraftNotice) -> bytes:
    """Render draft notice PDF reusing existing Tamil-aware ReportLab exporter."""
    return render_pdf(
        {
            "id": notice.draft_ref,
            "classification": "DRAFT — REQUIRES LEGAL APPROVAL",
            "status": notice.status,
            "target_url_or_handle": notice.target_url_or_handle,
            "approved_category": notice.approved_category,
            "template_code": notice.template_code,
            "evidence_references": notice.evidence_refs,
            "reviewer_remarks": notice.reviewer_remarks,
            "notice_body": notice.rendered_text,
            "disclaimer": DEFAULT_DISCLAIMER,
        }
    )
