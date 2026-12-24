
from datetime import datetime, timezone

from sqlalchemy import String, ForeignKey, DateTime, JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Investigation(Base):
    __tablename__ = "investigations"

    id: Mapped[int] = mapped_column(primary_key=True)

    indicator_id: Mapped[int] = mapped_column(
        ForeignKey("indicators.id"), index=True
    )

    agent_name: Mapped[str] = mapped_column(String(100))

    findings: Mapped[dict] = mapped_column(
        JSON, default=dict
    )

    status: Mapped[str] = mapped_column(
        String(30), default="pending"
    )

    review_status: Mapped[str] = mapped_column(
        String(30), default="unreviewed"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
