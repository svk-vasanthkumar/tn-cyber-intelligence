# Real FastAPI Complaint Management & Bulk Import (Phase 5.3)

Phase 5.3 integrates complaint listing, creation, detail inspection, single/batch indicator extraction, and multipart CSV/XLSX bulk upload with the real FastAPI backend when `VITE_DATA_MODE=api`, while leaving `VITE_DATA_MODE=mock` completely intact.

## Verified Backend Operation Inventory

All operations require a valid Bearer token (`Depends(authorize)`):

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `POST /api/v1/complaints/` | Create complaint | `administrator`, `investigator` | `{ complaint_ref (1–100), description (10–50000), source (default "manual"), category? (<=100) }` → `201 ComplaintResponse` (`409` dup ref, `422` invalid) |
| `GET /api/v1/complaints/?skip=0&limit=25` | List complaints | All 4 roles | Ordered `id DESC` → `{ total, items }` |
| `GET /api/v1/complaints/{complaint_id}` | Complaint details | All 4 roles | `ComplaintResponse` (`404` missing) |
| `POST /api/v1/uploads/complaints` | Bulk import | `administrator`, `investigator` | `multipart/form-data` field `file` → `{ filename, total_records, imported, duplicates, invalid, errors[] }` (`400` bad file, `413` >5 MB) |

## Upload Format & Limits (`backend/app/core/config.py`)

- Extensions: `.csv` (UTF-8 / UTF-8-sig) and `.xlsx` (openpyxl).
- Max file size: **5 MB** (`BodyLimit` middleware allows up to 6 MB total HTTP body).
- Max rows: **5,000**. Expanded XLSX archive guard: **50 MB**.
- Required columns: `complaint_ref`, `description`. Optional: `source` (defaults to `"bulk_upload"`), `category`.
- **Partial commit semantics**: Valid rows commit individually even when other rows fail validation or conflict on `complaint_ref`.

## Frontend Integration

- DTOs & runtime validators: `src/services/http/dto/complaints.ts`, `src/services/http/dto/uploads.ts`.
- Mappers: `src/services/http/mappers/complaints.ts`, `src/services/http/mappers/uploads.ts`.
- Services: `apiComplaints` and `apiUploads` exported from `src/services/index.ts`.
- Connected routes (`VITE_DATA_MODE=api`): `/complaints`, `/complaints/new`, `/complaints/:complaintId`, `/complaints/:complaintId/edit` (blocked notice), `/complaints/import`.
- Query state uses `src/hooks/useApiQuery.ts` scoped to the current officer ID with `AbortController` cleanup so account switches never flash stale records.
- CSV template & error-report downloads neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).

## Verified Compatibility Gaps (Backend Unmodified)

| Feature | Backend Support | API-Mode Behavior | Future Backend Extension |
|---|---|---|---|
| Complaint editing (`PUT`/`PATCH`) | Unsupported | Blocked at `/complaints/:id/edit` with localized notice | Add versioned `PATCH /api/v1/complaints/{id}` with audit trail |
| Complaint deletion | Unsupported | Not exposed | Keep soft-delete/retention policy server-side |
| `district` & `language` metadata | Not in `complaints` table | Omitted in API mode (never faked) | Add nullable columns + migration |
| Server-side search/filter/sort | Only `skip`/`limit` | Clean server pagination with real `total` | Add query filters (`status`, `category`, `q`) |
| Import job history | No table/endpoint | Shows immediate server `UploadResponse` only | Add `import_jobs` audit table |

## Testing

- Fixture HTTP suite: `npm run test:api-complaints-client`
- API-mode browser suite: `npm run test:api-complaints`
- Real isolated FastAPI verification passed against a temporary `TN_DB_PATH` SQLite database (English + Tamil persistence, duplicate `409`, analyst `403`, CSV partial import, missing-column `400`, logout revocation `401`).
