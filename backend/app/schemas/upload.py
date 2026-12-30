from typing import Literal

from pydantic import BaseModel


class UploadError(BaseModel):
    row: int
    complaint_ref: str | None = None
    reason: str


class UploadResponse(BaseModel):
    filename: str
    total_records: int
    imported: int
    duplicates: int
    invalid: int
    skipped: int = 0
    duplicate_existing: int = 0
    duplicate_in_file: int = 0
    errors: list[UploadError]


class ColumnMappingItem(BaseModel):
    source_column: str
    target_field: str | None = None
    status: Literal["mapped", "suspect", "preserved"]


class UploadPreviewRow(BaseModel):
    row: int
    complaint_ref: str
    description_preview: str
    description_length: int
    source: str
    category: str | None = None
    status: Literal["valid", "invalid", "duplicate"]
    duplicate_source: Literal["database", "file"] | None = None
    errors: list[str] = []


class UploadPreviewResponse(BaseModel):
    filename: str
    file_size: int
    total_records: int
    valid_count: int
    invalid_count: int
    duplicate_count: int
    duplicate_existing: int
    duplicate_in_file: int
    detected_columns: list[str]
    column_mapping: list[ColumnMappingItem]
    rows: list[UploadPreviewRow]
    errors: list[UploadError]
