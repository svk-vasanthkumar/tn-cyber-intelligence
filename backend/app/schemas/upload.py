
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
    errors: list[UploadError]
