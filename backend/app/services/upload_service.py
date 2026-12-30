
import json
import os
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, BadZipFile

import pandas as pd

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import (
    MAX_UPLOAD_SIZE,
    MAX_UPLOAD_ROWS,
    ALLOWED_UPLOAD_EXTENSIONS,
    REQUIRED_COMPLAINT_COLUMNS
)

from app.models.complaint import Complaint
from app.schemas.complaint import ComplaintCreate
from app.schemas.upload import (
    ColumnMappingItem,
    UploadError,
    UploadPreviewResponse,
    UploadPreviewRow,
    UploadResponse,
)

MAX_REF_LEN = 100
MIN_DESC_LEN = 10
MAX_DESC_LEN = 50000
MAX_SOURCE_LEN = 100
MAX_CATEGORY_LEN = 100
PREVIEW_DESC_CHARS = 240


DEFAULT_NCRP_ALIASES: dict[str, str] = {
    # Reference ID
    "complaint_ref": "complaint_ref",
    "acknowledgement no": "complaint_ref",
    "acknowledgement no.": "complaint_ref",
    "acknowledgment no": "complaint_ref",
    "ack no": "complaint_ref",
    "ack_no": "complaint_ref",
    "complaint id": "complaint_ref",
    "complaint_id": "complaint_ref",
    "ncrp id": "complaint_ref",
    "reference no": "complaint_ref",
    # Description / Crime Additional Information
    "description": "description",
    "crime additional information": "description",
    "additional information": "description",
    "incident details": "description",
    "complaint description": "description",
    "modus operandi": "description",
    # Category
    "category": "category",
    "crime category": "category",
    "sub category": "sub_category",
    "subcategory": "sub_category",
    "sub_category": "sub_category",
    # Source
    "source": "source",
    # Suspect detail fields merged into description text for extraction while preserved verbatim
    "suspect details": "suspect_field",
    "suspect name": "suspect_field",
    "suspect mobile": "suspect_field",
    "suspect phone": "suspect_field",
    "suspect email": "suspect_field",
    "suspect url": "suspect_field",
    "suspect website": "suspect_field",
    "suspect social handle": "suspect_field",
    "suspect upi": "suspect_field",
    "suspect upi id": "suspect_field",
    "suspect account": "suspect_field",
    "suspect bank account": "suspect_field",
    "suspect wallet": "suspect_field",
}


def load_ncrp_aliases() -> dict[str, str]:
    aliases = dict(DEFAULT_NCRP_ALIASES)
    raw = os.environ.get("TN_NCRP_ALIASES")
    if raw:
        try:
            custom = json.loads(raw)
            if isinstance(custom, dict):
                for key, target in custom.items():
                    if isinstance(key, str) and isinstance(target, str):
                        aliases[key.strip().lower()] = target.strip().lower()
        except ValueError:
            pass
    return aliases


def build_column_mapping(columns: list[str], aliases: dict[str, str]) -> list[ColumnMappingItem]:
    mapping: list[ColumnMappingItem] = []
    for col in columns:
        target = aliases.get(col.strip().lower())
        if target == "suspect_field":
            mapping.append(
                ColumnMappingItem(
                    source_column=col,
                    target_field="suspect_details",
                    status="suspect",
                )
            )
        elif target in ("complaint_ref", "description", "category", "sub_category", "source"):
            mapping.append(
                ColumnMappingItem(
                    source_column=col,
                    target_field=target,
                    status="mapped",
                )
            )
        else:
            mapping.append(
                ColumnMappingItem(
                    source_column=col,
                    target_field=None,
                    status="preserved",
                )
            )
    return mapping


def normalize_ncrp_row(record: dict, aliases: dict[str, str]) -> dict:
    """Map raw CSV/XLSX columns (including NCRP aliases) while preserving all originals without truncation."""
    originals = {
        str(k): (v.strip() if isinstance(v, str) else v)
        for k, v in record.items()
    }
    mapped: dict[str, str] = {}
    suspect_parts: list[str] = []
    sub_cat = ""
    for col, raw_val in originals.items():
        val = str(raw_val).strip() if raw_val is not None else ""
        if not val:
            continue
        target = aliases.get(col.strip().lower())
        if target == "complaint_ref" and "complaint_ref" not in mapped:
            mapped["complaint_ref"] = val
        elif target == "description":
            mapped["description"] = (
                f"{mapped['description']}\n{val}" if "description" in mapped else val
            )
        elif target == "category" and "category" not in mapped:
            mapped["category"] = val
        elif target == "sub_category":
            sub_cat = val
        elif target == "source" and "source" not in mapped:
            mapped["source"] = val
        elif target == "suspect_field":
            suspect_parts.append(f"{col}: {val}")

    desc = mapped.get("description", "")
    if suspect_parts:
        suspect_block = "\n".join(suspect_parts)
        desc = f"{desc}\nSuspect Details:\n{suspect_block}".strip() if desc else suspect_block

    category = mapped.get("category") or None
    if sub_cat:
        category = f"{category} / {sub_cat}" if category else sub_cat

    is_ncrp = any(
        k.strip().lower() != aliases.get(k.strip().lower(), k.strip().lower())
        for k in originals
    )
    default_source = "ncrp_upload" if is_ncrp else "bulk_upload"

    return {
        "complaint_ref": mapped.get("complaint_ref", "").strip(),
        "description": desc,
        "source": mapped.get("source", "").strip() or default_source,
        "category": category,
        "source_metadata": originals,
    }


def _validate_normalized_row(mapped: dict) -> list[str]:
    issues: list[str] = []
    ref = mapped["complaint_ref"]
    desc = mapped["description"]
    source = mapped["source"]
    category = mapped["category"]

    if not ref:
        issues.append("Complaint reference is required")
    elif len(ref) > MAX_REF_LEN:
        issues.append(
            f"Complaint reference exceeds {MAX_REF_LEN} characters ({len(ref)} given)"
        )

    desc_trimmed = desc.strip()
    if not desc_trimmed:
        issues.append("Incident description is required")
    elif len(desc_trimmed) < MIN_DESC_LEN:
        issues.append(
            f"Incident description must be at least {MIN_DESC_LEN} characters ({len(desc_trimmed)} given)"
        )
    elif len(desc) > MAX_DESC_LEN:
        issues.append(
            f"Incident description exceeds {MAX_DESC_LEN:,} characters ({len(desc):,} given)"
        )

    if len(source) > MAX_SOURCE_LEN:
        issues.append(
            f"Source exceeds {MAX_SOURCE_LEN} characters ({len(source)} given)"
        )

    if category and len(category) > MAX_CATEGORY_LEN:
        issues.append(
            f"Category exceeds {MAX_CATEGORY_LEN} characters ({len(category)} given)"
        )

    return issues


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
            raise ValueError("Invalid or corrupted XLSX file") from exc

    try:
        if extension == ".csv":
            try:
                decoded = content.decode("utf-8-sig")
            except UnicodeDecodeError as exc:
                raise ValueError(
                    "CSV file must be saved in UTF-8 encoding"
                ) from exc
            df = pd.read_csv(
                BytesIO(decoded.encode("utf-8")),
                dtype=str,
                keep_default_na=False,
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

    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            "Unable to parse the uploaded file. Check formatting and try again."
        ) from exc

    df.columns = [
        str(column).strip()
        for column in df.columns
    ]

    lowered = [c.lower() for c in df.columns]
    if len(lowered) != len(set(lowered)):
        raise ValueError("Duplicate column names detected")

    aliases = load_ncrp_aliases()
    present_targets = {aliases.get(c, c) for c in lowered}
    missing_columns = REQUIRED_COMPLAINT_COLUMNS - present_targets
    if missing_columns:
        raise ValueError(
            "Missing required columns: "
            + ", ".join(sorted(missing_columns))
        )

    if len(df) > MAX_UPLOAD_ROWS:
        raise ValueError(f"Maximum {MAX_UPLOAD_ROWS:,} records allowed per upload")

    if df.empty:
        raise ValueError("No complaint records found")

    return df.fillna("")


@dataclass
class UploadAnalysis:
    filename: str
    file_size: int
    total_records: int
    detected_columns: list[str]
    column_mapping: list[ColumnMappingItem]
    preview_rows: list[UploadPreviewRow]
    errors: list[UploadError]
    to_insert: list[tuple[int, ComplaintCreate, dict]]
    valid_count: int
    invalid_count: int
    duplicate_existing: int
    duplicate_in_file: int


def analyze_complaint_upload(
    db: Session,
    filename: str,
    content: bytes,
) -> UploadAnalysis:
    """Shared read-only parser and validator used identically by preview and import."""
    df = read_complaint_file(filename, content)
    aliases = load_ncrp_aliases()
    detected_columns = list(df.columns)
    column_mapping = build_column_mapping(detected_columns, aliases)

    raw_records = df.to_dict(orient="records")
    normalized_rows = [
        (row_num, normalize_ncrp_row(rec, aliases))
        for row_num, rec in enumerate(raw_records, start=2)
    ]

    candidate_refs = {
        row["complaint_ref"]
        for _, row in normalized_rows
        if row["complaint_ref"] and len(row["complaint_ref"]) <= MAX_REF_LEN
    }
    existing_refs: set[str] = set()
    ref_list = list(candidate_refs)
    for start in range(0, len(ref_list), 500):
        chunk = ref_list[start : start + 500]
        existing_refs.update(
            db.scalars(select(Complaint.complaint_ref).where(Complaint.complaint_ref.in_(chunk)))
        )

    seen_refs: set[str] = set()
    preview_rows: list[UploadPreviewRow] = []
    errors: list[UploadError] = []
    to_insert: list[tuple[int, ComplaintCreate, dict]] = []
    invalid_count = 0
    duplicate_existing = 0
    duplicate_in_file = 0

    for row_number, mapped in normalized_rows:
        ref = mapped["complaint_ref"]
        desc = mapped["description"]
        source = mapped["source"]
        category = mapped["category"]
        desc_preview = (
            desc[:PREVIEW_DESC_CHARS] + "…"
            if len(desc) > PREVIEW_DESC_CHARS
            else desc
        )

        issues = _validate_normalized_row(mapped)
        complaint: ComplaintCreate | None = None
        if not issues:
            try:
                complaint = ComplaintCreate(
                    complaint_ref=ref,
                    description=desc,
                    source=source,
                    category=category,
                )
            except ValidationError:
                issues.append("Invalid complaint data")

        if issues:
            invalid_count += 1
            reason = "; ".join(issues)
            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=ref or None,
                    reason=reason,
                )
            )
            preview_rows.append(
                UploadPreviewRow(
                    row=row_number,
                    complaint_ref=ref,
                    description_preview=desc_preview,
                    description_length=len(desc),
                    source=source,
                    category=category,
                    status="invalid",
                    errors=issues,
                )
            )
            continue

        assert complaint is not None
        if complaint.complaint_ref in existing_refs:
            duplicate_existing += 1
            reason = "Duplicate complaint reference (already exists in database)"
            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=complaint.complaint_ref,
                    reason=reason,
                )
            )
            preview_rows.append(
                UploadPreviewRow(
                    row=row_number,
                    complaint_ref=complaint.complaint_ref,
                    description_preview=desc_preview,
                    description_length=len(desc),
                    source=complaint.source,
                    category=complaint.category,
                    status="duplicate",
                    duplicate_source="database",
                    errors=[reason],
                )
            )
            continue

        if complaint.complaint_ref in seen_refs:
            duplicate_in_file += 1
            reason = "Duplicate complaint reference (repeated within uploaded file)"
            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=complaint.complaint_ref,
                    reason=reason,
                )
            )
            preview_rows.append(
                UploadPreviewRow(
                    row=row_number,
                    complaint_ref=complaint.complaint_ref,
                    description_preview=desc_preview,
                    description_length=len(desc),
                    source=complaint.source,
                    category=complaint.category,
                    status="duplicate",
                    duplicate_source="file",
                    errors=[reason],
                )
            )
            continue

        seen_refs.add(complaint.complaint_ref)
        to_insert.append((row_number, complaint, mapped["source_metadata"]))
        preview_rows.append(
            UploadPreviewRow(
                row=row_number,
                complaint_ref=complaint.complaint_ref,
                description_preview=desc_preview,
                description_length=len(desc),
                source=complaint.source,
                category=complaint.category,
                status="valid",
            )
        )

    return UploadAnalysis(
        filename=filename,
        file_size=len(content),
        total_records=len(df),
        detected_columns=detected_columns,
        column_mapping=column_mapping,
        preview_rows=preview_rows,
        errors=errors,
        to_insert=to_insert,
        valid_count=len(to_insert),
        invalid_count=invalid_count,
        duplicate_existing=duplicate_existing,
        duplicate_in_file=duplicate_in_file,
    )


def preview_complaint_upload(
    db: Session,
    filename: str,
    content: bytes,
) -> UploadPreviewResponse:
    """Read-only preview and validation without writing to the database."""
    analysis = analyze_complaint_upload(db, filename, content)
    return UploadPreviewResponse(
        filename=analysis.filename,
        file_size=analysis.file_size,
        total_records=analysis.total_records,
        valid_count=analysis.valid_count,
        invalid_count=analysis.invalid_count,
        duplicate_count=analysis.duplicate_existing + analysis.duplicate_in_file,
        duplicate_existing=analysis.duplicate_existing,
        duplicate_in_file=analysis.duplicate_in_file,
        detected_columns=analysis.detected_columns,
        column_mapping=analysis.column_mapping,
        rows=analysis.preview_rows,
        errors=analysis.errors,
    )


def process_complaint_upload(
    db: Session,
    filename: str,
    content: bytes
) -> UploadResponse:
    analysis = analyze_complaint_upload(db, filename, content)

    imported = 0
    duplicate_existing = analysis.duplicate_existing
    duplicate_in_file = analysis.duplicate_in_file
    errors = list(analysis.errors)

    if analysis.to_insert:
        try:
            db.add_all(
                [
                    Complaint(
                        complaint_ref=item.complaint_ref,
                        description=item.description,
                        source=item.source,
                        category=item.category,
                        source_metadata=meta,
                    )
                    for _, item, meta in analysis.to_insert
                ]
            )
            db.commit()
            imported = len(analysis.to_insert)
        except IntegrityError:
            db.rollback()
            for row_number, complaint, meta in analysis.to_insert:
                try:
                    db.add(
                        Complaint(
                            complaint_ref=complaint.complaint_ref,
                            description=complaint.description,
                            source=complaint.source,
                            category=complaint.category,
                            source_metadata=meta,
                        )
                    )
                    db.commit()
                    imported += 1
                except IntegrityError:
                    db.rollback()
                    duplicate_existing += 1
                    errors.append(
                        UploadError(
                            row=row_number,
                            complaint_ref=complaint.complaint_ref,
                            reason="Duplicate complaint reference (already exists in database)"
                        )
                    )
            errors.sort(key=lambda e: e.row)

    total_duplicates = duplicate_existing + duplicate_in_file
    return UploadResponse(
        filename=filename,
        total_records=analysis.total_records,
        imported=imported,
        duplicates=total_duplicates,
        invalid=analysis.invalid_count,
        skipped=total_duplicates,
        duplicate_existing=duplicate_existing,
        duplicate_in_file=duplicate_in_file,
        errors=errors
    )
