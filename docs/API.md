# API Reference — TN Cyber Intelligence

Base URL: `http://127.0.0.1:8000/api/v1` (Swagger UI at `/docs`, live schema at `/openapi.json`, snapshot at [openapi.json](openapi.json)).

Total OpenAPI operations: **81** (public: `GET /`, `GET /api/v1/health`, `POST /api/v1/auth/login`; all other operations require `Authorization: Bearer <token>`).

## Standard Status Codes

| Code | Meaning |
|---|---|
| `400` | Invalid upload format, malformed CSV/XLSX, encoding error, or missing required columns. |
| `401` | Missing, expired, or revoked bearer session token. |
| `403` | Role restriction or independent-review violation (cannot approve own case). |
| `404` | Requested resource not found. |
| `409` | Duplicate complaint reference, reused request key mismatch, self-lockout/last-admin guard, locked review, or tampered evidence. |
| `413` | Request body (> 6 MB) or uploaded file (> 5 MB) exceeds limit. |
| `422` | Field/schema validation failure (includes string `detail` and optional `fields`). |
| `429` | Login rate limit exceeded (15 attempts per 60s per client host). |
| `503` | Health check database unavailability. |

## Core Endpoint Groups

### Authentication & Officer Management (`/auth`)
- `POST /api/v1/auth/login` — Public login returning `{ access_token, token_type, expires_at, role }`.
- `POST /api/v1/auth/logout` — Revoke current session token.
- `POST /api/v1/auth/officers` — Admin: create officer (`username`, `password` 14–256 chars, `role`).
- `GET /api/v1/auth/officers` — Admin: list/search officers (`q`, `role`, `active`, `skip`, `limit`), returns `{ total, active_admins, items[] }`.
- `GET /api/v1/auth/officers/{username}` — Admin: retrieve single officer summary (`username`, `role`, `active`, `active_sessions`).
- `PATCH /api/v1/auth/officers/{username}` — Admin: update `role` and/or `active`; revokes active sessions on role change or deactivation; blocks self-lockout/self-demotion and removing last active admin (`409`).
- `POST /api/v1/auth/officers/{username}/reset-password` — Admin: reset passphrase (14–256 chars), revoke all active sessions, return `{ username, sessions_revoked }`.

### Health & Dashboard
- `GET /` — Public service info.
- `GET /api/v1/health` — Public health status (`status`, `database`, `version`).
- `GET /api/v1/dashboard` — Aggregate counts, distributions, trends, database status, and Ollama health (`since` optional `YYYY-MM-DD`).
- `GET /api/v1/dashboard/investigations` — Paginated investigations (`skip`, `limit` 1–100, `order`, `status`, `complaint_id`, `review_queue`).

### Complaints & Bulk Uploads
- `POST /api/v1/complaints/` — Create complaint (`complaint_ref`, `description` 10–50,000 chars, `source`, optional `category`, optional validated `source_metadata`).
- `GET /api/v1/complaints/` — Paginated complaint list with optional server-side search **`q`** across `complaint_ref`, `category`, `source`, and `description` (`skip`, `limit` 1–100, `q` max 100 chars).
- `GET /api/v1/complaints/{complaint_id}` — Complaint details including `source_metadata`.
- `POST /api/v1/uploads/complaints/preview` — **Read-only** CSV/XLSX parse, NCRP column mapping, and row validation preview (never modifies the database). Reports valid, duplicate (`database` vs `file`), and field-specific invalid errors without truncating values.
- `POST /api/v1/uploads/complaints` — Import valid unique complaints from CSV/XLSX using the exact same `analyze_complaint_upload` validator as preview.

### Indicators, Correlation & Graph
- `POST /api/v1/indicators/extract/{complaint_id}` — Extract digital indicators from complaint text.
- `GET /api/v1/indicators/` — Filterable paginated indicators (`skip`, `limit`, `indicator_type`, `complaint_id`).
- `POST /api/v1/correlation/extract-pending` — Batch extract pending complaints.
- `GET /api/v1/correlation/shared-indicators` — Indicators shared across `min_complaints`+.
- `GET /api/v1/correlation/clusters` — Connected complaint clusters.
- `GET /api/v1/correlation/graph` — Relationship graph nodes and edges.

### Specialist Analysis & Local AI
- `POST /api/v1/analysis/website` — Website HTML/form/risk inspection (never visits URLs by default).
- `POST /api/v1/analysis/domain` — Domain/DNS/TLS analysis using supplied or authorised records.
- `POST /api/v1/analysis/infrastructure` — Shared IP/NS/cert/payment infrastructure relations.
- `POST /api/v1/analysis/payment` — UPI, account, gateway, QR, and payment red-flag analysis.
- `GET /api/v1/llm/health` — Local Ollama status (`model`, `available`, `mode`, `reason`).
- `POST /api/v1/llm/analyze` — Standalone bounded local AI suggestion call.

### Investigations, Risk, Evidence, Review & Reports
- `POST /api/v1/investigations` — Queue background LangGraph investigation (`202`, supports `request_key` idempotency).
- `GET /api/v1/investigations/{uid}` — Case status & review status.
- `GET /api/v1/investigations/{uid}/agents` — Individual step timings and states.
- `GET /api/v1/investigations/{uid}/results` — Consolidated findings (`complaint`, `indicators`, `correlation`, `website`, `domain`, `payment`, `context`, `risk`, `evidence`, `report`).
- `POST /api/v1/investigations/{uid}/cancel` — Cancel queued/running investigation.
- `GET /api/v1/complaints/{complaint_id}/risk-history` — Historical priority assessments.
- `POST /api/v1/investigations/{uid}/evidence` — Upload artifact (`kind`, `source`, `content_base64`, max 4 MiB; locked after review).
- `GET /api/v1/investigations/{uid}/evidence` — Evidence manifest metadata.
- `GET /api/v1/evidence/{eid}/verify` — Re-hash stored bytes and return `{ intact }`.
- `GET /api/v1/evidence/{eid}/download` — Download verified artifact (`409` if tampered).
- `POST /api/v1/investigations/{uid}/review` — Independent officer decision (`approved` or `returned`, comment min 3 chars, optional findings).
- `GET /api/v1/investigations/{uid}/report` — Preliminary or officer-reviewed JSON report.
- `GET /api/v1/investigations/{uid}/report.pdf` — Tamil-shaped PDF export.
- `GET /api/v1/audit` — Admin-only paginated audit trail (`skip`, `limit` 1–200).

### Intelligence Repository, Collection, Processing & Monitoring
- **Intelligence** (`/intelligence`): blacklist entries, batch import, indicator statuses, infrastructure pivots, consolidated website intelligence records & CSV/XLSX/JSON exports.
- **Collection** (`/collection`): controlled website collection jobs (disabled by default unless authorised).
- **Processing** (`/processing`): fraud taxonomy, versioned scoring configs (admin-only create), website/fraud classification & independent verification (`403` self-review), draft Section 79(3)(b) notices & `.docx`/`.pdf` exports (verified-only `409` gate).
- **Monitoring** (`/monitoring`): monitoring targets (paginated), controlled run/cancel, change snapshots, and alerts (paginated + CSV/XLSX export).

## Live Schema Verification

Always treat `http://127.0.0.1:8000/openapi.json` as the authoritative runtime schema.
