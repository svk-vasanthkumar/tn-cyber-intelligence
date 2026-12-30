import json
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


MAX_METADATA_KEYS = 40
MAX_METADATA_BYTES = 20_000
MAX_METADATA_VALUE_LEN = 2_000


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

    source_metadata: dict | None = Field(
        default=None
    )

    @field_validator("source_metadata")
    @classmethod
    def validate_source_metadata(cls, value: dict | None) -> dict | None:
        if value is None:
            return None
        if len(value) > MAX_METADATA_KEYS:
            raise ValueError(f"Metadata supports at most {MAX_METADATA_KEYS} fields")
        cleaned: dict[str, str | int | float | bool | None] = {}
        for raw_key, raw_val in value.items():
            key = str(raw_key).strip()
            if not key or len(key) > 100:
                raise ValueError("Metadata field names must be 1 to 100 characters")
            if raw_val is None or isinstance(raw_val, (bool, int, float)):
                cleaned[key] = raw_val
            elif isinstance(raw_val, str):
                trimmed = raw_val.strip()
                if len(trimmed) > MAX_METADATA_VALUE_LEN:
                    raise ValueError(
                        f"Metadata field '{key}' exceeds {MAX_METADATA_VALUE_LEN} characters"
                    )
                if trimmed:
                    cleaned[key] = trimmed
            else:
                raise ValueError(f"Metadata field '{key}' must be a plain value")
        if not cleaned:
            return None
        if len(json.dumps(cleaned, ensure_ascii=False).encode("utf-8")) > MAX_METADATA_BYTES:
            raise ValueError(f"Metadata exceeds the {MAX_METADATA_BYTES}-byte limit")
        return cleaned


class ComplaintResponse(ComplaintCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    source_metadata: dict | None = None
    created_at: datetime


class ComplaintListResponse(BaseModel):
    total: int
    items: list[ComplaintResponse]
