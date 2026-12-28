# Phase 4.13 digital evidence management

Phase 4.13 implements frontend-only synthetic evidence artifact generation, real Web Crypto SHA-256 hashing, integrity verification, safe plain-text inspection, download blocking on mismatch, and an administrator-only disposable tamper demonstration.

## Backend alignment (`backend/app/services/evidence.py` & `artifacts.py`)

- **Collected artifacts**: `website`, `domain`, `payment`, `context`, `risk`, and `results` (execution run summary manifest) serialized deterministically via canonical sorted-key JSON (`ensure_ascii=False`, preserving Tamil UTF-8).
- **Exact UTF-8 byte count**: computed via `new TextEncoder().encode(text).byteLength`.
- **Real cryptographic hashing**: `crypto.subtle.digest('SHA-256', bytes)` via existing `digest.ts`. Known NIST vector `"abc"` verified in `tests/evidence.mjs`.
- **Download safety**: mismatching artifacts are blocked (`409 Conflict`, button disabled). HTML artifacts download with `.txt` suffix (`safeDownloadFileName`).
- **Source directory note**: frontend files live under `src/features/artifacts/` and `src/services/mock/artifacts/` because root `.gitignore` ignores any directory named `evidence/`. URL routes remain `/evidence`, `/evidence/integrity`, and `/evidence/:evidenceId`.

## Routes

| Route | Component (lazy) | Permission |
|---|---|---|
| `/evidence` | `EvidenceListPage` | `read` |
| `/evidence/integrity` | `EvidenceIntegrityPage` | `read` (admin sees disposable tamper demo) |
| `/evidence/:evidenceId` | `EvidenceDetailPage` | `read` |

## Limitations & Phase 4.14 handoff

- Prototype browser-stored artifacts are **not** legally certified evidence or an immutable chain of custody.
- `TamperDemonstration` mutates only an isolated in-memory copy and never touches persisted evidence or original SHA-256 digests.
- LocalStorage quota is bounded (`maxArtifactBytes: 256 KiB`, `maxPreviewChars: 8,000`, `maxBatchVerify: 20`).
- Officer review decisions and investigation report generation are implemented in Phase 4.14 — see [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md).

## API Mode (Phase 5.5)

- When `VITE_DATA_MODE=api`, `/evidence`, `/evidence/:evidenceId`, and `/evidence/integrity` connect directly to FastAPI SQLite BLOB artifacts (`GET /investigations/{uid}/evidence`, `GET /evidence/{eid}/{verify,download}`) with independent browser Web Crypto SHA-256 verification. See [API_EVIDENCE.md](API_EVIDENCE.md).
