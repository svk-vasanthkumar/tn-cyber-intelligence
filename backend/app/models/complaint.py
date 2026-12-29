from datetime import datetime, timezone

from sqlalchemy import JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, UTCDate


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[int] = mapped_column(primary_key=True)

    complaint_ref: Mapped[str] = mapped_column(String(100), unique=True, index=True)

    description: Mapped[str] = mapped_column(Text)

    source: Mapped[str] = mapped_column(String(100), default="manual")

    category: Mapped[str | None] = mapped_column(String(100), nullable=True)

    status: Mapped[str] = mapped_column(String(30), default="pending")

    source_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)

    created_at: Mapped[datetime] = mapped_column(
        UTCDate(), default=lambda: datetime.now(timezone.utc)
    )
