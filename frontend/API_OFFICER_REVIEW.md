# Real FastAPI Officer Review Integration (Phase 5.6)

Phase 5.6 connects officer review queue inspection, sequential evidence integrity checks, local-only confirmation checklists, and `approved`/`returned` review decision submission to FastAPI when `VITE_DATA_MODE=api`, while preserving mock mode completely.

## Newly Integrated Backend Operation

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `POST /api/v1/investigations/{uid}/review` | Submit officer review decision | `administrator`, `reviewer` (`@access("reviewer")`) | Request (`extra="forbid"`, stripped): `{ decision: "approved" \| "returned", comment: str (3–2000), findings?: str \| null (<=4000) }` → `Verdict { actor, case_id, decision, comment, findings, created_at }` |

- Queue listing reuses the already-integrated `GET /api/v1/dashboard/investigations?review_queue=true` operation (not double-counted).
- Evidence checks reuse `GET /api/v1/investigations/{uid}/evidence` and `GET /api/v1/evidence/{eid}/verify` sequentially (bounded, one artifact at a time).

## Atomic Predicate & Server-Side Integrity Enforcement

- `backend/app/api/review.py` atomically updates `Case.review_status` **only** when `review_status == "pending"` AND `status in ("completed", "partial")`; otherwise it returns HTTP `409 Investigation is not awaiting review`.
- When `decision == "approved"`, the server verifies that `case.result["evidence"]` is non-empty, every expected ID is present in the manifest, and `all(intact(f) for f in files)`. On failure, the server rolls back the update, records `Audit(action="approval_integrity_failure", target=uid)`, and returns HTTP `409 Complete and intact evidence required`.
- Timeout errors display an explicit reconciliation notice telling officers to reload investigation status before retrying.

## Connected Routes

| Route | Component | Roles / Guard |
|---|---|---|
| `/reviews` | `ConnectedReviewQueuePage` | `review` (`reviewer`, `administrator`) |
| `/reviews/history` | `ConnectedReviewHistoryPage` | `review` (current `review_status` list only) |
| `/reviews/:investigationId` | `ConnectedReviewDetailPage` | `review` |

## Verified Governance & Compatibility Gaps (Backend Unmodified)

- **No server-side self-review enforcement**: `Case` has no `owner` or `created_by` column. The frontend discloses this explicitly and never fabricates ownership metadata.
- **No `rejected` decision**: Only `approved` and `returned` are accepted by the backend schema.
- **No persisted checklist**: The three review confirmation checkboxes are local session confirmations only — never written to `LocalStorage` and never sent in the API payload.
- **No review-history revision endpoint**: `/reviews/history` honestly renders each investigation's current `review_status` from `/dashboard/investigations`.
- **No separate submission transition**: Eligible cases enter `pending` automatically upon `completed` or `partial` status.
