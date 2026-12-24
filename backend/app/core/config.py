
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]

PROJECT_NAME = "TN Cyber Intelligence"
PROJECT_VERSION = "1.0.0"

API_PREFIX = "/api/v1"

DATABASE_URL = f"sqlite:///{(BASE_DIR / 'tn_cyber.db').as_posix()}"

UPLOAD_DIR = BASE_DIR / "uploads"
EVIDENCE_DIR = BASE_DIR / "evidence"

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
