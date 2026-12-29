"""Additive v2 models for intelligence status, blacklist, cache, infrastructure and jobs."""

from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.workflow import now


class IndicatorStatus(Base):
    """Persistent analyst/system intelligence classification for an indicator."""

    __tablename__ = "indicator_statuses"
    __table_args__ = (
        UniqueConstraint("indicator_type", "normalized_value", name="uq_indicator_status_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    indicator_type: Mapped[str] = mapped_column(String(50), index=True)
    normalized_value: Mapped[str] = mapped_column(Text, index=True)
    status: Mapped[str] = mapped_column(String(40), default="New", index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(120), default="system")
    previous_complaints: Mapped[int] = mapped_column(Integer, default=0)
    previous_actions: Mapped[list] = mapped_column(JSON, default=list)
    updated_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class BlacklistEntry(Base):
    """Authorised local blacklist repository entry with provenance and reliability."""

    __tablename__ = "blacklist_entries"
    __table_args__ = (
        UniqueConstraint(
            "indicator_type",
            "normalized_value",
            "source",
            name="uq_blacklist_indicator_source",
        ),
        Index(
            "ix_blacklist_lookup",
            "indicator_type",
            "normalized_value",
            "active",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    indicator_type: Mapped[str] = mapped_column(String(50), index=True)
    normalized_value: Mapped[str] = mapped_column(Text, index=True)
    source: Mapped[str] = mapped_column(String(150), index=True)
    reliability: Mapped[str] = mapped_column(String(30), default="unverified")
    status: Mapped[str] = mapped_column(String(40), default="Reported", index=True)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_timestamp: Mapped[datetime | None] = mapped_column(nullable=True)
    previous_complaints: Mapped[int] = mapped_column(Integer, default=0)
    previous_actions: Mapped[list] = mapped_column(JSON, default=list)
    imported_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)


class IntelligenceCache(Base):
    """Expiring local cache for authorised intelligence lookups."""

    __tablename__ = "intelligence_cache"

    cache_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), index=True)
    target: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    source: Mapped[str] = mapped_column(String(150), default="local")
    status: Mapped[str] = mapped_column(String(30), default="ok")
    fetched_at: Mapped[datetime] = mapped_column(default=now)
    expires_at: Mapped[datetime] = mapped_column(index=True)


class InfrastructureRelation(Base):
    """Persisted infrastructure correlation edge with provenance."""

    __tablename__ = "infrastructure_relations"
    __table_args__ = (
        UniqueConstraint(
            "relation_type",
            "pivot_value",
            "source_entity",
            "target_entity",
            name="uq_infra_relation_edge",
        ),
        Index("ix_infra_pivot", "relation_type", "pivot_value"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[str | None] = mapped_column(
        ForeignKey("cases.id"), nullable=True, index=True
    )
    relation_type: Mapped[str] = mapped_column(String(50), index=True)
    pivot_value: Mapped[str] = mapped_column(Text)
    source_entity: Mapped[str] = mapped_column(Text)
    target_entity: Mapped[str] = mapped_column(Text)
    provenance: Mapped[dict] = mapped_column(JSON, default=dict)
    source: Mapped[str] = mapped_column(String(150), default="local_correlation")
    note: Mapped[str] = mapped_column(
        Text,
        default="Shared hosting or infrastructure alone does not establish malicious association.",
    )
    observed_at: Mapped[datetime] = mapped_column(default=now, index=True)


class CollectionJob(Base):
    """Bounded background intelligence collection job for status/cancellation/recovery."""

    __tablename__ = "collection_jobs"
    __table_args__ = (
        Index("ix_collection_jobs_status_created", "status", "created_at"),
    )

    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    kind: Mapped[str] = mapped_column(String(40), index=True)
    target: Mapped[str] = mapped_column(Text)
    case_id: Mapped[str | None] = mapped_column(
        ForeignKey("cases.id"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(30), default="queued", index=True)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)
