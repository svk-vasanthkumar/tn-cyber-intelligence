
import json
import os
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
from app.schemas.upload import UploadResponse, UploadError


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


def normalize_ncrp_row(record: dict, aliases: dict[str, str]) -> dict:
    """Map raw CSV/XLSX columns (including NCRP aliases) while preserving all originals."""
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
    desc = desc[:50000]

    category = mapped.get("category") or None
    if sub_cat:
        category = f"{category} / {sub_cat}" if category else sub_cat
    if category:
        category = category[:100]

    is_ncrp = any(
        k.strip().lower() != aliases.get(k.strip().lower(), k.strip().lower())
        for k in originals
    )
    default_source = "ncrp_upload" if is_ncrp else "bulk_upload"

    return {
        "complaint_ref": mapped.get("complaint_ref", "").strip(),
        "description": desc,
        "source": mapped.get("source") or default_source,
        "category": category,
        "source_metadata": originals if is_ncrp or len(originals) > 4 else originals,
    }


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
        str(column).strip()
        for column in df.columns
    ]

    lowered = [c.lower() for c in df.columns]
    if len(lowered) != len(set(lowered)):
        raise ValueError("Duplicate column names detected")

    aliases = load_ncrp_aliases()
    present_targets = {aliases.get(c, c) for c in lowered}
    # Allow rows where suspect fields provide description text if Crime Additional Information exists
    missing_columns = REQUIRED_COMPLAINT_COLUMNS - present_targets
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
    aliases = load_ncrp_aliases()

    raw_records = df.to_dict(orient="records")
    normalized_rows = [
        (row_num, normalize_ncrp_row(rec, aliases))
        for row_num, rec in enumerate(raw_records, start=2)
    ]
    candidate_refs = {
        row["complaint_ref"]
        for _, row in normalized_rows
        if row["complaint_ref"]
    }
    existing_refs: set[str] = set()
    ref_list = list(candidate_refs)
    for start in range(0, len(ref_list), 500):
        chunk = ref_list[start : start + 500]
        existing_refs.update(
            db.scalars(select(Complaint.complaint_ref).where(Complaint.complaint_ref.in_(chunk)))
        )

    imported = 0
    duplicates = 0
    invalid = 0
    errors: list[UploadError] = []
    seen_refs: set[str] = set()
    to_insert: list[tuple[int, ComplaintCreate, dict]] = []

    for row_number, mapped in normalized_rows:
        complaint_ref = mapped["complaint_ref"]

        try:
            complaint = ComplaintCreate(
                complaint_ref=complaint_ref,
                description=mapped["description"],
                source=mapped["source"],
                category=mapped["category"],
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
            continue

        if complaint.complaint_ref in existing_refs or complaint.complaint_ref in seen_refs:
            duplicates += 1
            errors.append(
                UploadError(
                    row=row_number,
                    complaint_ref=complaint_ref,
                    reason="Duplicate complaint reference"
                )
            )
            continue

        seen_refs.add(complaint.complaint_ref)
        to_insert.append((row_number, complaint, mapped["source_metadata"]))

    if to_insert:
        try:
            db.add_all(
                [
                    Complaint(**item.model_dump(), source_metadata=meta)
                    for _, item, meta in to_insert
                ]
            )
            db.commit()
            imported = len(to_insert)
        except IntegrityError:
            db.rollback()
            for row_number, complaint, meta in to_insert:
                try:
                    db.add(Complaint(**complaint.model_dump(), source_metadata=meta))
                    db.commit()
                    imported += 1
                except IntegrityError:
                    db.rollback()
                    duplicates += 1
                    errors.append(
                        UploadError(
                            row=row_number,
                            complaint_ref=complaint.complaint_ref,
                            reason="Duplicate complaint reference"
                        )
                    )
            errors.sort(key=lambda e: e.row)

    return UploadResponse(
        filename=filename,
        total_records=len(df),
        imported=imported,
        duplicates=duplicates,
        invalid=invalid,
        errors=errors
    )
