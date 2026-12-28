# Real FastAPI Evidence Management & SHA-256 Verification (Phase 5.5)

Phase 5.5 integrates real evidence metadata, backend integrity verification, exact-byte Blob downloads, and sequential integrity checking into `/evidence`, `/evidence/:evidenceId`, and `/evidence/integrity` when `VITE_DATA_MODE=api`.

## Newly Integrated Backend Operations

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `GET /api/v1/investigations/{uid}/evidence` | Evidence manifest | All 4 roles | `Metadata[] { id (32-hex), case_id, kind, source, size, digest (64-hex SHA-256), created_at }` |
| `GET /api/v1/evidence/{eid}/verify` | Integrity verification | All 4 roles | `{ intact: boolean }` (`404` missing) |
| `GET /api/v1/evidence/{eid}/download` | Exact-byte download | All 4 roles | `application/octet-stream` (`409` integrity check failed, `404` missing, `X-Content-Type-Options: nosniff`) |

## Storage Isolation & Tamper Verification

- **SQLite BLOB storage**: `backend/app/services/evidence.py` stores artifact bytes directly inside SQLite (`Artifact.content`), so isolating `TN_DB_PATH` completely isolates evidence artifacts too (zero writes to `backend/evidence/`).
- **Exact-byte browser check**: Downloads compute an independent browser Web Crypto SHA-256 over the exact `Blob` bytes (separate from backend verification) and revoke temporary object URLs immediately after triggering the download.
- **Controlled disposable tamper test**: Verified on a temporary SQLite DB — flipping 1 byte flipped `GET /evidence/{eid}/verify` to `{ intact: false }` and blocked `GET /evidence/{eid}/download` with HTTP `409`.
- The disposable UI tamper demonstration remains strictly **mock-only**. Real backend evidence is never modified from the frontend.
- `POST /api/v1/investigations/{uid}/evidence` (upload) remains deferred.
- **Phase 5.6 link**: Backend review approval (`POST /api/v1/investigations/{uid}/review`) enforces complete and intact SQLite evidence artifacts server-side; flipping 1 byte in a disposable DB returns HTTP `409 Complete and intact evidence required` and records `approval_integrity_failure` in `audit_events`. See [API_OFFICER_REVIEW.md](API_OFFICER_REVIEW.md).
