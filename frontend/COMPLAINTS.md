# Phase 4.8 complaint management and bulk import

Phase 4.8 implements the frontend-only complaint management workspace backed exclusively by the central versioned LocalStorage mock database (`tnci.mock.database`). No requests are made to FastAPI, NCRP or Ollama.

## Route inventory

| Route | Component | Permission | Notes |
|---|---|---|---|
| `/complaints` | `ComplaintListPage` | `read` | Search, filters, sorting, pagination, stats and actions |
| `/complaints/new` | `ComplaintCreatePage` | `investigate` | Manual registration with shared validation |
| `/complaints/import` | `ComplaintImportPage` (lazy chunk) | `investigate` | Multi-step CSV/XLSX import wizard |
| `/complaints/:complaintId` | `ComplaintDetailPage` | `read` | Tabbed detail view, extraction and related links |
| `/complaints/:complaintId/edit` | `ComplaintEditPage` | `investigate` | Safe metadata editing with lock enforcement |

## Architecture

```
src/features/complaints/
  ComplaintListPage.tsx
  ComplaintCreatePage.tsx
  ComplaintDetailPage.tsx
  ComplaintEditPage.tsx
  ComplaintImportPage.tsx          # Lazy-loaded route chunk (~165 kB / 48 kB gzip)
  components/
    ComplaintForm.tsx              # Shared create/edit form + unsaved guard
    ComplaintIndicatorPanel.tsx    # Defanged indicator list + extract/re-extract
  import/
    FileSelectionStep.tsx          # Drag-and-drop, picker, templates & limits
    ColumnMappingStep.tsx          # Worksheet selector, alias mapping & warnings
    ImportPreviewStep.tsx          # Validation counts, filters, modes & confirmation
    ImportResultsStep.tsx          # Outcome banner, counts & error report download
  utils/
    validation.ts                  # Alias auto-mapping & row validator
    parsing.ts                     # Client-side CSV/XLSX parser + safety guards
    export.ts                      # Formula-safe templates & CSV error report
src/services/mock/
  complaintValidation.ts           # Shared schema rules, districts & aliases
  extraction.ts                    # Deterministic local regex indicator extractor
  adapter.ts                       # overview, detail, bulkImport, extract, create, update
src/styles/complaints.css
```

## Supported fields and backend alignment

Core `Complaint` fields stay strictly aligned with existing domain invariants (no speculative officer assignment field was added):

- `reference` (backend `complaint_ref`): required, trimmed, `1–100` characters, case-insensitive unique (`409 Conflict` on duplicate). Prototype identifiers are free-form — not an official NCRP format.
- `description`: required, `10–50,000` characters, multiline English/Tamil/Tanglish preserved verbatim and rendered as plain text (never raw HTML).
- `district` (frontend local field): required, validated against the 38 Tamil Nadu districts.
- `category`: optional/nullable, one of the 9 canonical categories (`banking`, `kyc`, `investment`, `jobs`, `shopping`, `impersonation`, `digital-arrest`, `loan`, `messaging`). Import also accepts common aliases such as `Investment Fraud`, `Job Fraud`, `Shopping Fraud` and `Phishing`.
- `source`: `'manual' | 'import' | 'synthetic'` (preserved read-only after creation).
- `language`: `'en' | 'ta' | 'tanglish'`.
- `status`: `'pending' | 'extracted'`.
- `createdAt`: ISO 8601 UTC string, displayed and filtered using `Asia/Kolkata` (`IST`, UTC+05:30).

## Permission matrix

Permissions reuse `allows(role, permission)` from `src/services/mock/permissions.ts`:

| Capability | Administrator | Investigator | Reviewer | Analyst |
|---|---|---|---|---|
| List, search, filter, view details & linked records | Yes | Yes | Yes | Yes |
| Register complaint (`/complaints/new`) | Yes | Yes | — | — |
| Edit permitted complaint fields (`/complaints/:id/edit`) | Yes | Yes | — | — |
| Bulk import CSV/XLSX (`/complaints/import`) | Yes | Yes | — | — |
| Trigger preliminary indicator extraction | Yes | Yes | — | — |
| Unrestricted deletion in operational UI | — | — | — | — |

Permissions are enforced in navigation, route guards, UI controls and mock service execution (authorization runs before payload validation in `bulkImport`).

## Editing safety and limitations

- Complaints linked to a **completed or partial investigation** or **officer-reviewed / verified evidence** are locked against edits (`409 Conflict`).
- Complaints with linked indicator occurrences or active/queued investigations allow metadata updates while locking the original narrative (`narrativeLocked: true`).
- Narrative version history is not modeled in the backend snapshot; this prototype preserves narrative integrity by locking linked narratives instead of silently rewriting history.
- Complaint deletion exists in the mock repository for unit compatibility but is intentionally not exposed as an operational UI action.

## Bulk import workflow, limits and security

Client-side dependencies (zero production vulnerabilities reported by `npm audit --omit=dev`):

- `papaparse` `^5.7.2` (patches `< 5.7.1` quadratic CSV DoS advisory)
- `read-excel-file` `^9.3.32` (browser export with `detailed: true` for formula detection and `worker: false`)
- `write-excel-file` `^4.1.23` (browser export for real `.xlsx` sample templates)

Limits and safety guards:

- Accepted extensions: `.csv` and `.xlsx` only (`.xlsm`, `.xlsb` and macro-enabled formats are rejected).
- Maximum file size: **5 MB** (`5,242,880` bytes).
- Maximum expanded XLSX archive size: **25 MB** (central directory decompression guard against zip bombs).
- Maximum non-blank data rows per import: **1,000** rows (bounded for LocalStorage).
- UTF-8 BOM stripping, quoted CSV fields, embedded newlines, empty-row tracking, duplicate header disambiguation and safe Excel `Date` formatting (`YYYY-MM-DD`).
- Spreadsheet formulas are **never executed**; XLSX formula cells mapped to complaint fields flag the affected row as invalid.
- Sample CSV/XLSX templates and CSV error reports apply formula-injection sanitization (prefixing cells starting with `=`, `+`, `-`, `@`, tab or CR with `'`).
- Error reports include only `source_row`, `complaint_ref`, `error_category` and `validation_message` — never full complaint narratives.

### Duplicate handling and transaction semantics

- Preview **never** modifies the database.
- Both within-file and existing database duplicates (case-insensitive `reference`) are detected in preview and **rechecked inside `transact()`** at execution time.
- Modes:
  - **Valid non-duplicate rows only (`valid_only`)**: atomically persists all valid unique rows and skips duplicates/invalid rows.
  - **Strict validation (`strict`)**: rejects the entire batch with zero persisted records if any row is invalid or duplicate.
- Writes run inside a single `transact()` Web Lock / atomic `localStorage.setItem`; if storage quota or simulated failure occurs, zero records are persisted and the UI states this explicitly.
- Import results are scoped to the current session workflow; no persistent import history table exists in the backend snapshot.

## Preliminary indicator extraction

`complaints.extract(id, actor)` runs deterministic local regex extraction (`src/services/mock/extraction.ts`) covering URLs, domains, IPv4 addresses, emails, phones, UPI handles, Ethereum candidates, Bitcoin candidates, social profiles and messaging links.

- Canonical indicators (`DigitalIndicator`) are deduplicated by `type:normalized`.
- Occurrences (`IndicatorOccurrence`) are deduplicated by `complaintId:indicatorId` so re-running extraction never duplicates occurrences.
- Zero-indicator narratives complete honestly with `totalDetected: 0`.
- Extracted values are rendered **defanged and non-clickable** (e.g. `hxxps://phish-demo[.]example`).
- No URLs are fetched and no DNS, WHOIS, payment or contact verification occurs.
- Results are explicitly labeled preliminary and subject to officer verification.

## Dashboard and audit integration

- Create, update, bulk import and extraction all commit through `transact()`, notifying subscribers so Phase 4.7 dashboards update counts, distributions, trends, pending extraction counts and unique/occurrence totals automatically.

## API Mode (Phase 5.3)

- When `VITE_DATA_MODE=api`, `/complaints`, `/complaints/new`, `/complaints/:complaintId`, and `/complaints/import` connect directly to FastAPI (`GET/POST /api/v1/complaints/`, `GET /{id}`, `POST /api/v1/uploads/complaints`, `POST /api/v1/indicators/extract/{id}`, `POST /api/v1/correlation/extract-pending`).
- Editing (`/complaints/:complaintId/edit`) is explicitly blocked because the backend exposes no `PUT`/`PATCH` complaint endpoint. Unsupported `district` and `language` metadata are omitted without fabricating values. See [API_COMPLAINTS.md](API_COMPLAINTS.md).
- Audit events reference the authenticated officer ID/role, action (`create`, `update`, `bulk-import`, `extract`), resource reference and safe summary without copying full complaint narratives.
- Non-admin views of complaint activity exclude failed/denied audit records.

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:complaints
npm.cmd run test:dashboard
npm.cmd run test:auth
npm.cmd run test:mock
npm.cmd run test:shell
npm.cmd run test:showcase
```

`tests/complaints.mjs` covers list/search/filter/sort/paging, create/validation/duplicate/edit/404, Tamil preservation, defanged extraction and idempotency, zero-indicator handling, macro rejection, CSV/XLSX template round-trips, multiline quoted CSV, batch/existing duplicate detection, strict mode, formula-injection sanitization, narrative-free error reports, live dashboard count updates, service-level RBAC (`403`), audit attribution, dark mode, enlarged Tamil responsive widths (`1920`–`390` px), zero backend/external requests and axe-core WCAG 2.1 AA scans.

## Future backend integration and limitations

- Backend `GET /api/v1/complaints/` uses numeric `complaint_id`, `skip` and `limit` (max 100) without district/category/date query filters.
- Backend `POST /api/v1/uploads/complaints` expects `multipart/form-data` and allows up to `5,000` rows; an API adapter will replace client-side parsing persistence while preserving preview UX.
- Backend `POST /api/v1/indicators/extract/{complaint_id}` persists occurrence-shaped indicator rows.
- Complaint editing (`PUT`/`PATCH`), `overview`, `detail`, `district`, `language` and persistent import history have no backend OpenAPI operations in the current snapshot (see [API_MAPPING.md](API_MAPPING.md)).
- Indicator repositories, correlation workspaces and interactive graphs are implemented in Phase 4.9 (see [INTELLIGENCE.md](INTELLIGENCE.md)), and investigation management is implemented in Phase 4.10 (see [INVESTIGATIONS.md](INVESTIGATIONS.md)); agent execution, evidence, review and report workflows remain placeholders until later phases.
- Formal accessibility certification and full-stack verification remain deferred.
