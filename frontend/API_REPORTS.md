# Real FastAPI Report Exports Integration (Phase 5.6)

Phase 5.6 connects investigation report listing, live JSON retrieval, defanged indicator inspection, evidence digest display, and authenticated `%PDF-`-verified PDF downloads to FastAPI when `VITE_DATA_MODE=api`, while preserving mock mode completely.

## Newly Integrated Backend Operations

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `GET /api/v1/investigations/{uid}/report` | Dynamic JSON report export | All 4 roles | `Export { id, classification ("preliminary" \| "officer-reviewed"), generated_utc, status, summary, observed_submission, extracted_indicators, linked_groups, offline_analysis, automated_suggestions, priority, unknown, evidence: Metadata[], executions: Execution[], officer_review: dict \| null }` (`409 Report unavailable` if not `completed`/`partial`) |
| `GET /api/v1/investigations/{uid}/report.pdf` | Dynamic PDF report download | All 4 roles | `application/pdf`, `Content-Disposition: attachment; filename="{uid}.pdf"` (`409` if not `completed`/`partial`) |

## Dynamic Generation & Classification Semantics

- Reports are generated **dynamically on every `GET` request** directly from current database records (`backend/app/api/reports.py`).
- Classification flips from `"preliminary"` to `"officer-reviewed"` automatically once an `officer_reviews` row exists for the case (applies to both `approved` and `returned` decisions).
- No separate `POST` generation endpoint, immutable versioned snapshot history, or digital signature exists on the backend.
- JSON downloads preserve the validated original backend payload (`rawDto`) and exact UTF-8 Tamil Unicode verbatim.
- PDF downloads verify `Content-Type: application/pdf` and the exact 5-byte `%PDF-` magic header before saving via sanitized filenames (`sanitizeReportFileName`) and revoking the temporary object URL.

## Tamil Unicode PDF Shaping

- `backend/app/services/reports.py` uses ReportLab + Windows `Nirmala.ttc` (`TNTamil`) via `shapeStr` to shape Tamil runs separately from Courier ASCII runs.
- When `Nirmala.ttc` is unavailable or characters cannot be shaped, the backend falls back cleanly to ASCII `\uXXXX` escapes while JSON preserves full Unicode verbatim.
- Real isolated FastAPI verification produced a valid **30,545-byte** `%PDF-` report embedding `TNTamil`/`Nirmala` for a mixed Tamil + English synthetic complaint.

## Connected Routes

| Route | Component | Roles / Guard |
|---|---|---|
| `/reports` | `ConnectedReportListPage` | `read` (all 4 roles) |
| `/reports/generate` | `ConnectedReportGeneratePage` | `read` (eligible case selector linking to `GET` preview) |
| `/reports/:reportId` | `ConnectedReportDetailPage` | `read` (all 4 roles) |
