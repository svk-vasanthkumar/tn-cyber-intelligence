
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]

PROJECT_NAME = "TN Cyber Intelligence"
PROJECT_VERSION = "1.0.0"

API_PREFIX = "/api/v1"

import os
DB_PATH=Path(os.environ.get("TN_DB_PATH") or BASE_DIR/"tn_cyber.db").resolve()
DATABASE_URL=f"sqlite:///{DB_PATH.as_posix()}"

UPLOAD_DIR = BASE_DIR / "uploads"
EVIDENCE_DIR = BASE_DIR / "evidence"

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
MAX_UPLOAD_SIZE = 5 * 1024 * 1024
MAX_UPLOAD_ROWS = 5000

ALLOWED_UPLOAD_EXTENSIONS = {".csv", ".xlsx"}

REQUIRED_COMPLAINT_COLUMNS = {
    "complaint_ref",
    "description"
}