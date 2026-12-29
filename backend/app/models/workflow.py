from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def now() -> datetime:
    return datetime.now(UTC)


class Case(Base):
    __tablename__ = "cases"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    request_key: Mapped[str | None] = mapped_column(unique=True)
    status: Mapped[str] = mapped_column(default="queued", index=True)
    review_status: Mapped[str] = mapped_column(default="pending", index=True)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by: Mapped[str | None] = mapped_column(default=None)
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class Step(Base):
    __tablename__ = "agent_runs"
    __table_args__ = (UniqueConstraint("case_id", "name"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    name: Mapped[str]
    status: Mapped[str]
    attempts: Mapped[int] = mapped_column(default=1)
    started_at: Mapped[datetime] = mapped_column(default=now)
    elapsed_ms: Mapped[int | None]


class Assessment(Base):
    __tablename__ = "priority_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    level: Mapped[str] = mapped_column(index=True)
    details: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(default=now)


class Artifact(Base):
    __tablename__ = "artifacts"
    id: Mapped[str] = mapped_column(primary_key=True, default=lambda: uuid4().hex)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    kind: Mapped[str]
    source: Mapped[str]
    size: Mapped[int]
    digest: Mapped[str]
    content: Mapped[bytes] = mapped_column(deferred=True)
    created_at: Mapped[datetime] = mapped_column(default=now)


class Audit(Base):
    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[str]
    action: Mapped[str]
    target: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)


class Report(Base):
    __tablename__ = "case_reports"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), primary_key=True)
    summary: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(default=now)


class Review(Base):
    __tablename__ = "officer_reviews"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), primary_key=True)
    actor: Mapped[str] = mapped_column(ForeignKey("officers.username"))
    decision: Mapped[str]
    comment: Mapped[str]
    findings: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(default=now)


class Officer(Base):
    __tablename__ = "officers"
    username: Mapped[str] = mapped_column(primary_key=True)
    role: Mapped[str]
    password_hash: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)


class Token(Base):
    __tablename__ = "officer_sessions"
    digest: Mapped[str] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(ForeignKey("officers.username"), index=True)
    expires_at: Mapped[datetime] = mapped_column(index=True)
