"""Additive v3 models for Step 3 scoring configs, classification, review, consolidated intel, notices and monitoring."""

from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.workflow import now


class ScoringConfig(Base):
    """Versioned administrator-managed scoring rules, weights and thresholds."""

    __tablename__ = "scoring_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    version_tag: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    scope: Mapped[str] = mapped_column(String(20), index=True)  # "payment" | "website"
    weights: Mapped[dict] = mapped_column(JSON)
    thresholds: Mapped[list] = mapped_column(JSON)
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)


class WebsiteIntelligence(Base):
    """Consolidated per-website intelligence record (Requirement C)."""

    __tablename__ = "website_intelligence"
    __table_args__ = (
        Index("ix_website_intel_complaint", "complaint_id"),
        Index("ix_website_intel_domain", "domain"),
        Index("ix_website_intel_risk", "risk_level"),
        Index("ix_website_intel_verif", "verification_status"),
    )

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"))
    case_id: Mapped[str | None] = mapped_column(ForeignKey("cases.id"), nullable=True, index=True)
    original_url: Mapped[str] = mapped_column(Text)
    final_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    domain: Mapped[str] = mapped_column(String(255))
    website_type: Mapped[str] = mapped_column(String(80), default="suspicious_undetermined")
    fraud_type: Mapped[str] = mapped_column(String(80), default="suspicious_undetermined")
    blacklist_status: Mapped[str] = mapped_column(String(40), default="Unknown")
    blacklist_source: Mapped[str | None] = mapped_column(String(150), nullable=True)
    domain_age_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    hosting: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ip_addresses: Mapped[list] = mapped_column(JSON, default=list)
    payment_mode: Mapped[list] = mapped_column(JSON, default=list)
    gateway_domains: Mapped[list] = mapped_column(JSON, default=list)
    anonymous_transfer: Mapped[bool] = mapped_column(Boolean, default=False)
    suspicious_payment: Mapped[bool] = mapped_column(Boolean, default=False)
    payment_red_flags: Mapped[list] = mapped_column(JSON, default=list)
    website_red_flags: Mapped[list] = mapped_column(JSON, default=list)
    payment_risk_pct: Mapped[float] = mapped_column(Float, default=0.0)
    weighted_risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    red_flag_count: Mapped[int] = mapped_column(Integer, default=0)
    applicable_criteria: Mapped[int] = mapped_column(Integer, default=0)
    red_flag_pct: Mapped[float] = mapped_column(Float, default=0.0)
    risk_level: Mapped[str] = mapped_column(String(20), default="Low")
    scoring_config_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ai_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    evidence_available: Mapped[bool] = mapped_column(Boolean, default=False)
    evidence_ids: Mapped[list] = mapped_column(JSON, default=list)
    verification_status: Mapped[str] = mapped_column(String(40), default="pending")
    reviewer_remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommended_action: Mapped[str] = mapped_column(String(120), default="Pending human review")
    evidence_captured_at: Mapped[datetime | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class ClassificationRecord(Base):
    """Persistent website/fraud classification preserving original AI recommendations."""

    __tablename__ = "classification_records"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    case_id: Mapped[str | None] = mapped_column(ForeignKey("cases.id"), nullable=True, index=True)
    website_intel_id: Mapped[str | None] = mapped_column(
        ForeignKey("website_intelligence.id"), nullable=True, index=True
    )
    target_url_or_handle: Mapped[str] = mapped_column(Text)
    ai_category: Mapped[str] = mapped_column(String(80))
    ai_subcategories: Mapped[list] = mapped_column(JSON, default=list)
    ai_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_confidence_source: Mapped[str] = mapped_column(String(40), default="none")
    ai_mode: Mapped[str] = mapped_column(String(30), default="deterministic")
    ai_rationale: Mapped[str] = mapped_column(Text, default="")
    final_category: Mapped[str] = mapped_column(String(80))
    final_website_type: Mapped[str] = mapped_column(String(80), default="suspicious_undetermined")
    verification_status: Mapped[str] = mapped_column(String(40), default="pending", index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class ReviewAction(Base):
    """Immutable append-only officer review history (Requirement B(l))."""

    __tablename__ = "review_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    classification_id: Mapped[str | None] = mapped_column(
        ForeignKey("classification_records.id"), nullable=True, index=True
    )
    case_id: Mapped[str | None] = mapped_column(ForeignKey("cases.id"), nullable=True, index=True)
    actor: Mapped[str] = mapped_column(String(64))
    decision: Mapped[str] = mapped_column(String(40))
    selected_category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    remarks: Mapped[str] = mapped_column(Text)
    evidence_refs: Mapped[list] = mapped_column(JSON, default=list)
    red_flag_verdicts: Mapped[dict] = mapped_column(JSON, default=dict)
    enforcement_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)


class NoticeTemplate(Base):
    """Configurable Section 79(3)(b) draft justification template."""

    __tablename__ = "notice_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150))
    category: Mapped[str] = mapped_column(String(80), default="general")
    subject_template: Mapped[str] = mapped_column(Text)
    body_template: Mapped[str] = mapped_column(Text)
    legal_disclaimer: Mapped[str] = mapped_column(
        Text,
        default="SAMPLE DRAFT TEMPLATE — NOT LEGALLY APPROVED. Requires review by legal counsel and an authorised officer.",
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)


class DraftNotice(Base):
    """Draft Section 79(3)(b) notice requiring legal and officer approval."""

    __tablename__ = "draft_notices"

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    draft_ref: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    classification_id: Mapped[str] = mapped_column(
        ForeignKey("classification_records.id"), index=True
    )
    website_intel_id: Mapped[str | None] = mapped_column(
        ForeignKey("website_intelligence.id"), nullable=True, index=True
    )
    template_code: Mapped[str] = mapped_column(String(60))
    target_url_or_handle: Mapped[str] = mapped_column(Text)
    approved_category: Mapped[str] = mapped_column(String(80))
    evidence_refs: Mapped[list] = mapped_column(JSON, default=list)
    reviewer_remarks: Mapped[str] = mapped_column(Text, default="")
    rendered_text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(40), default="draft_requires_legal_approval")
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)


class MonitoringTarget(Base):
    """Persistent periodic monitoring target with anti-overlap flag."""

    __tablename__ = "monitoring_targets"
    __table_args__ = (Index("ix_monitoring_next_run", "enabled", "next_run_at"),)

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    target: Mapped[str] = mapped_column(String(512), unique=True, index=True)
    target_type: Mapped[str] = mapped_column(String(20))  # "url" | "domain"
    interval_seconds: Mapped[int] = mapped_column(Integer, default=3600)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    running: Mapped[bool] = mapped_column(Boolean, default=False)
    last_status: Mapped[str] = mapped_column(String(40), default="idle")
    last_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    last_run_at: Mapped[datetime | None] = mapped_column(nullable=True)
    next_run_at: Mapped[datetime | None] = mapped_column(nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class MonitoringSnapshot(Base):
    """Historical snapshot captured for a monitoring target."""

    __tablename__ = "monitoring_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    target_id: Mapped[str] = mapped_column(ForeignKey("monitoring_targets.id"), index=True)
    status: Mapped[str] = mapped_column(String(40))
    snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    changes: Mapped[list] = mapped_column(JSON, default=list)
    captured_at: Mapped[datetime] = mapped_column(default=now, index=True)


class MonitoringAlert(Base):
    """Change alert generated when monitoring detects differences."""

    __tablename__ = "monitoring_alerts"
    __table_args__ = (Index("ix_monitoring_alerts_ack", "acknowledged", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    target_id: Mapped[str] = mapped_column(ForeignKey("monitoring_targets.id"), index=True)
    snapshot_id: Mapped[int] = mapped_column(ForeignKey("monitoring_snapshots.id"))
    change_type: Mapped[str] = mapped_column(String(60))
    severity: Mapped[str] = mapped_column(String(20), default="medium")
    summary: Mapped[str] = mapped_column(Text)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(default=now)
