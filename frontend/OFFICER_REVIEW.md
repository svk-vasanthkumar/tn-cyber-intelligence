# Phase 4.14 human-in-the-loop officer review

Phase 4.14 implements the independent officer review workflow aligned with `backend/app/api/review.py`. **Execution status** (`queued`, `running`, `completed`, `partial`, `failed`, `cancelled`) and **review status** (`not_submitted`, `pending`, `approved`, `returned`, `rejected`) remain strictly separated.

## Verified backend parity vs prototype extensions

| Feature | Backend status (`review.py`) | Frontend Phase 4.14 |
|---|---|---|
| Decisions `approved`, `returned` | Supported | Supported (remarks 3–2,000 chars) |
| Decision `rejected` | Not in enum | Explicit prototype-only extension |
| Eligibility (`completed` \| `partial`) | Enforced | Enforced |
| Fresh SHA-256 verification before `approved` | Enforced (`409` on mismatch) | Enforced via Web Crypto (`verifyEvidenceBytes`) |
| Self-review prohibition | Prototype extra | Mandatory — applies to **both investigators and administrators** (`403`) |
| Submission dialog & manual checklist | Prototype extra | Explicit optional metadata (`reviewSubmission`, `checklist`) |
| Concurrent decision protection | DB atomic `UPDATE` | Web Locks-serialized `transact()` (`409` on duplicate) |
| Corrections & resubmission | Prototype extra | Preserves original `returned` review; resubmission advances `revision` |

## Routes

| Route | Component (lazy) | Permission |
|---|---|---|
| `/reviews` | `ReviewQueuePage` | `review` (`reviewer`, `administrator`) |
| `/reviews/history` | `ReviewHistoryPage` | `review` |
| `/reviews/:investigationId` | `ReviewDetailPage` | `read` (mutation requires `review` + non-owner) |

## Limitations

An approved review does **not** establish criminal liability or authorize enforcement. Browser-stored review history and audit records are prototype data, not immutable legal records. Officer role changes, deactivation, and session invalidation are documented in [ADMINISTRATION.md](ADMINISTRATION.md); historical review records remain preserved when an officer becomes inactive.

## API mode (Phase 5.6)

When `VITE_DATA_MODE=api`, `/reviews`, `/reviews/history`, and `/reviews/:investigationId` switch to real FastAPI integration via `ConnectedReview*` pages (`POST /api/v1/investigations/{uid}/review` and `GET /api/v1/dashboard/investigations?review_queue=true`). See [API_OFFICER_REVIEW.md](API_OFFICER_REVIEW.md) for backend governance disclosures (no server-side self-review enforcement, no `rejected` decision, local-only checklist, no revision history endpoint).
