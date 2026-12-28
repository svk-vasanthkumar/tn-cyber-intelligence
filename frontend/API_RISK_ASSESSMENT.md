# Real FastAPI Risk Assessment & History (Phase 5.5)

Phase 5.5 integrates complaint-scoped risk history and investigation risk breakdown into `/investigations/risk` and `/investigations/:investigationId/risk` when `VITE_DATA_MODE=api`.

## Newly Integrated Backend Operation

- **`GET /api/v1/complaints/{cid}/risk-history`** (all 4 roles) → `History[] { investigation_id, review_status, created_at, priority: Priority }`.

## Semantics (`backend/app/agents/risk.py`)

- Persisted backend score (`0–100`), classification thresholds (`25 / 50 / 75`), `version`, `dimensions`, `contributions`, `coverage`, `missing`, and `interpretation` are authoritative and never overwritten client-side.
- UI distinguishes **raw contribution total** from **capped final score** (`rawTotal > score`).
- Risk scores represent provisional review priority only — never criminal guilt or enforcement authorization.
- Because no global risk listing endpoint exists on FastAPI, `/investigations/risk` provides an honest complaint-scoped workflow derived from `GET /api/v1/dashboard/investigations`.
