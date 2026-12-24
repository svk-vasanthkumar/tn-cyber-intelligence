
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class IndicatorResponse(BaseModel):

    model_config = ConfigDict(
        from_attributes=True
    )

    id: int
    complaint_id: int
    indicator_type: str
    value: str
    normalized_value: str | None
    extraction_method: str
    created_at: datetime


class ExtractionResponse(BaseModel):

    complaint_id: int
    complaint_ref: str
    total_detected: int
    newly_saved: int
    duplicates: int
    indicators: list[IndicatorResponse]


class IndicatorListResponse(BaseModel):

    total: int
    items: list[IndicatorResponse]
