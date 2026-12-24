
from datetime import datetime, timezone

from sqlalchemy import String, Text, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Evidence(Base):
    __tablename__ = "evidence"

    id: Mapped[int] = mapped_column(primary_key=True)

    investigation_id: Mapped[int] = mapped_column(
        ForeignKey("investigations.id"), index=True
    )

    evidence_type: Mapped[str] = mapped_column(String(50))

    file_path: Mapped[str] = mapped_column(Text)

    source_reference: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    sha256_hash: Mapped[str] = mapped_column(String(64))

    collected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc)
    )
