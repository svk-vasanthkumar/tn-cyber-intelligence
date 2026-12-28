# Phase 4.14 investigation report generation

Phase 4.14 implements immutable versioned report snapshots, a genuine zero-dependency multi-page A4 PDF 1.4 generator, canonical UTF-8 JSON export, and a dedicated A4 `@media print` stylesheet.

## Backend alignment (`backend/app/services/reports.py` & `api/reports.py`)

- **Report agent integration**: The 10th agent (`report`) automatically generates a **preliminary, unreviewed** report snapshot (`classification: 'preliminary'`, `reviewId: null`) atomically inside `executionCoordinator.ts`.
- **Preliminary vs officer-reviewed**: `reports.generate()` requires an `approved` review before creating an `officer-reviewed` report (`409` otherwise) and a `rejected` review before creating a `rejected-summary`. Earlier versions are **never overwritten**.
- **Snapshot immutability**: Report previews render the frozen `snapshot` stored at generation time rather than mutating historical exports when live records change.

## Zero-dependency PDF 1.4 export & Tamil shaping disclosure

- `src/services/mock/reports/pdfExport.ts` generates genuine binary **A4 (`595 x 842 pt`) PDF 1.4** documents (`%PDF-1.4`, navy government header bar, repeated footer & page numbers, wrapped SHA-256 hashes, `xref`, `startxref`, `%%EOF`) with **zero new npm dependencies**.
- **Tamil shaping honesty**: Browser direct PDF generation uses built-in Helvetica/Courier (ASCII-safe) and explicitly substitutes a notice token for Tamil runs so corrupted unshaped glyphs are never emitted — mirroring `backend/app/services/reports.py` fallback behavior. **Full shaped Tamil Unicode** (via `@fontsource/noto-sans-tamil`) is preserved verbatim in both **JSON export** and **browser Print-to-PDF** (`src/styles/report-print.css`).

## Routes

| Route | Component (lazy) | Permission |
|---|---|---|
| `/reports` | `ReportListPage` | `read` |
| `/reports/generate` | `ReportGeneratePage` | `read` (mutation requires `investigate` or `review`) |
| `/reports/:reportId` | `ReportPreviewPage` | `read` |

## Limitations

Reports contain synthetic prototype data only — no official police seals, digital signatures, or forensic certifications are produced.

## API mode (Phase 5.6)

When `VITE_DATA_MODE=api`, `/reports`, `/reports/generate`, and `/reports/:reportId` switch to real FastAPI dynamic report exports (`GET /api/v1/investigations/{uid}/report` and `/report.pdf` with `%PDF-` signature validation and server-side Tamil shaping via `Nirmala.ttc`). See [API_REPORTS.md](API_REPORTS.md).
