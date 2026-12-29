from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]

PROJECT_NAME = "TN Cyber Intelligence"
PROJECT_VERSION = "1.0.0"

API_PREFIX = "/api/v1"

import os

DB_PATH = Path(os.environ.get("TN_DB_PATH") or BASE_DIR / "tn_cyber.db").resolve()
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

UPLOAD_DIR = BASE_DIR / "uploads"
EVIDENCE_DIR = BASE_DIR / "evidence"

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
MAX_UPLOAD_SIZE = 5 * 1024 * 1024
MAX_UPLOAD_ROWS = 5000

ALLOWED_UPLOAD_EXTENSIONS = {".csv", ".xlsx"}

REQUIRED_COMPLAINT_COLUMNS = {"complaint_ref", "description"}


def _env_int(name: str, default: int, minimum: int, maximum: int) -> int:
    try:
        value = int(os.environ.get(name, str(default)))
    except ValueError:
        return default
    return min(maximum, max(minimum, value))


# External intelligence collection stays OFF by default until explicitly authorised.
def external_collection_enabled() -> bool:
    return os.environ.get("TN_EXTERNAL_COLLECTION_ENABLED", "0") == "1"


def browser_collection_enabled() -> bool:
    return os.environ.get("TN_BROWSER_ENABLED", "0") == "1"


def blacklist_feeds_enabled() -> bool:
    return os.environ.get("TN_BLACKLIST_FEEDS_ENABLED", "0") == "1"


def browser_concurrency() -> int:
    return _env_int("TN_BROWSER_CONCURRENCY", 1, 1, 2)


def collection_timeout_seconds() -> int:
    return _env_int("TN_COLLECTION_TIMEOUT", 10, 1, 30)


def collection_max_bytes() -> int:
    return _env_int("TN_COLLECTION_MAX_BYTES", 1024 * 1024, 4096, 4 * 1024 * 1024)


def collection_max_redirects() -> int:
    return _env_int("TN_COLLECTION_MAX_REDIRECTS", 5, 0, 10)


def intel_cache_ttl_seconds() -> int:
    return _env_int("TN_INTEL_CACHE_TTL", 3600, 0, 604800)


INTELLIGENCE_STATUSES = (
    "New",
    "Previously Reported",
    "Blacklisted",
    "Under Monitoring",
    "Previously Actioned",
    "Whitelisted",
    "Benign",
)

BLACKLIST_STATUSES = (
    "Confirmed Blacklisted",
    "Reported",
    "Suspected",
    "Not Found",
    "Unknown",
)
