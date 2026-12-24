from datetime import datetime, timezone

from sqlalchemy import ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, UTCDate


class Indicator(Base):
    __table_args__ = (
        Index(
            "uq_indicator_per_complaint",
            "complaint_id",
            "indicator_type",
            "normalized_value",
            unique=True,
        ),
    )
    __tablename__ = "indicators"

    id: Mapped[int] = mapped_column(primary_key=True)

    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)

    indicator_type: Mapped[str] = mapped_column(String(50), index=True)

    value: Mapped[str] = mapped_column(Text)

    normalized_value: Mapped[str | None] = mapped_column(
        Text, nullable=True, index=True
    )

    extraction_method: Mapped[str] = mapped_column(String(50), default="regex")

    created_at: Mapped[datetime] = mapped_column(
        UTCDate(), default=lambda: datetime.now(timezone.utc)
    )
