
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, BadZipFile

import pandas as pd

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import (
    MAX_UPLOAD_SIZE,
    MAX_UPLOAD_ROWS,
    ALLOWED_UPLOAD_EXTENSIONS,
    REQUIRED_COMPLAINT_COLUMNS
)

from app.schemas.complaint import ComplaintCreate
from app.schemas.upload import UploadResponse, UploadError

from app.services.complaint_service import (
    create_complaint,
    DuplicateComplaintError
)


def read_complaint_file(
    filename: str,
    content: bytes
):
    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_UPLOAD_EXTENSIONS:
        raise ValueError("Only CSV and XLSX files are supported")

    if not content:
        raise ValueError("Uploaded file is empty")

    if len(content) > MAX_UPLOAD_SIZE:
        raise ValueError("File exceeds the 5 MB size limit")

    # Limit expanded XLSX archive size
    if extension == ".xlsx":
        try:
            with ZipFile(BytesIO(content)) as archive:
                expanded_size = sum(
                    item.file_size for item in archive.infolist()
                )

                if expanded_size > 50 * 1024 * 1024:
                    raise ValueError("Expanded XLSX file is too large")

        except BadZipFile as exc:
            raise ValueError("Invalid XLSX file") from exc

    try:
        if extension == ".csv":
            df = pd.read_csv(
                BytesIO(content),
                dtype=str,
                keep_default_na=False,
                encoding="utf-8-sig",
                nrows=MAX_UPLOAD_ROWS + 1
            )

        else:
            df = pd.read_excel(
                BytesIO(content),
                dtype=str,
                keep_default_na=False,
                engine="openpyxl",
                nrows=MAX_UPLOAD_ROWS + 1
            )

    except Exception as exc:
        raise ValueError(
            "Unable to read the uploaded file"
        ) from exc

    df.columns = [
        str(column).strip().lower()
        for column in df.columns
    ]

    if df.columns.duplicated().any():
        raise ValueError("Duplicate column names detected")

    missing_columns = (
        REQUIRED_COMPLAINT_COLUMNS - set(df.columns)
    )

    if missing_columns:
        raise ValueError(
            "Missing required columns: "
            + ", ".join(sorted(missing_columns))
        )

    if len(df) > MAX_UPLOAD_ROWS:
        raise ValueError("Maximum 5000 records allowed")

    if df.empty:
        raise ValueError("No complaint records found")

    return df.fillna("")


def process_complaint_upload(
    db: Session,
    filename: str,
    content: bytes
):
    df = read_complaint_file(filename, content)

    imported = 0
    duplicates = 0
    invalid = 0
    errors = []

    for row_number, record in enumerate(
        df.to_dict(orient="records"),
        start=2
    ):
        complaint_ref = str(
            record.get("complaint_ref", "")
        ).strip()

        try:
            complaint = ComplaintCreate(
                complaint_ref=complaint_ref,
                description=str(
                    record.get("description", "")
                ),
                source=str(
                    record.get("source", "")
                ).strip() or "bulk_upload",
                category=str(
                    record.get("category", "")
                ).strip() or None
            )

            create_complaint(db, complaint)

            imported += 1

        except DuplicateComplaintError:
            duplicates += 1

            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=complaint_ref,
                    reason="Duplicate complaint reference"
                )
            )

        except ValidationError:
            invalid += 1

            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=complaint_ref,
                    reason="Invalid complaint data"
                )
            )

    return UploadResponse(
        filename=filename,
        total_records=len(df),
        imported=imported,
        duplicates=duplicates,
        invalid=invalid,
        errors=errors
    )
