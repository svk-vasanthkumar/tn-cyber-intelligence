
from datetime import datetime

from pydantic import BaseModel, Field, ConfigDict


class ComplaintCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    complaint_ref: str = Field(
        min_length=1,
        max_length=100
    )

    description: str = Field(
        min_length=10,
        max_length=50000
    )

    source: str = Field(
        default="manual",
        min_length=1,
        max_length=100
    )

    category: str | None = Field(
        default=None,
        max_length=100
    )


class ComplaintResponse(ComplaintCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    source_metadata: dict | None = None
    created_at: datetime


class ComplaintListResponse(BaseModel):
    total: int
    items: list[ComplaintResponse]
