
from datetime import datetime, timezone

from sqlalchemy import (
    String, Float, ForeignKey, DateTime,
    JSON, CheckConstraint
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RiskAssessment(Base):
    __tablename__ = "risk_assessments"

    __table_args__ = (
        CheckConstraint(
            "risk_score >= 0 AND risk_score <= 100",
            name="valid_risk_score"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)

    indicator_id: Mapped[int] = mapped_column(
        ForeignKey("indicators.id"), index=True
    )

    risk_type: Mapped[str] = mapped_column(String(50))

    risk_score: Mapped[float] = mapped_column(Float)

    risk_level: Mapped[str] = mapped_column(String(30))

    classification: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    risk_factors: Mapped[list] = mapped_column(
        JSON, default=list
    )

    review_status: Mapped[str] = mapped_column(
        String(30), default="unreviewed"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
