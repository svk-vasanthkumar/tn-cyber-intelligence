
from datetime import datetime, timezone

from sqlalchemy import String, Text, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Indicator(Base):
    __tablename__ = "indicators"

    id: Mapped[int] = mapped_column(primary_key=True)

    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("complaints.id"), index=True
    )

    indicator_type: Mapped[str] = mapped_column(
        String(50), index=True
    )

    value: Mapped[str] = mapped_column(Text)

    normalized_value: Mapped[str | None] = mapped_column(
        Text, nullable=True, index=True
    )

    extraction_method: Mapped[str] = mapped_column(
        String(50), default="regex"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
