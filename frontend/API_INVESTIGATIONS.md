# Real FastAPI Investigations Integration (Phase 5.4)

Phase 5.4 connects investigation listing, asynchronous creation, detail monitoring, result summaries, and cooperative cancellation to FastAPI when `VITE_DATA_MODE=api`, while preserving `VITE_DATA_MODE=mock` completely.

## Verified Backend Operation Inventory

All operations require a valid Bearer token (`Depends(authorize)`):

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `POST /api/v1/investigations` | Create & queue case | `administrator`, `investigator` | `{ complaint_id (>0), request_key? (8–100) }` (`extra="forbid"`) → `202 Status` (immediately queues `BackgroundTasks.add_task(run, row.id)`) |
| `GET /api/v1/dashboard/investigations` | Paginated repository | All 4 roles | Query: `status?`, `review_queue?`, `order`, `complaint_id?`, `skip`, `limit` → `{ total, items: Status[] }` |
| `GET /api/v1/investigations/{uid}` | Status check / polling | All 4 roles | `Status { id, complaint_id, status, review_status, created_at, updated_at }` |
| `GET /api/v1/investigations/{uid}/results` | Persisted results | All 4 roles | `dict` (`409` if status not `completed`/`partial`) |
| `POST /api/v1/investigations/{uid}/cancel` | Cooperative cancel | `administrator`, `investigator` | `Status` (`409` if already ended) |

## Execution Semantics & Idempotency

- `POST /api/v1/investigations` is **asynchronous**: it returns HTTP `202` with `status: "queued"` and starts the ten-agent LangGraph workflow in a FastAPI background task.
- **No separate start endpoint** exists; creation immediately queues execution.
- Client generates `request_key` (`inv-<uuid>`) per submission; identical `(request_key, request_digest)` replays return the existing UID (`202`), while conflicting digests return `409`.
- Timeout errors display an explicit reconciliation notice telling officers not to resubmit blindly.
- **Cancellation is cooperative**: backend marks `queued`/`running` → `cancelled`, and the running LangGraph loop halts before starting the next unstarted step.

## AI Execution & Ollama Status

- Verified backend configuration keys (`backend/app/agents/context.py`): `TN_OLLAMA_ENABLED`, `TN_OLLAMA_MODEL` (`tn-cyber-ai`), `TN_OLLAMA_PORT` (`11434`), `TN_OLLAMA_TIMEOUT` (`45`), `TN_OLLAMA_KEEP_ALIVE` (`0`).
- Result summary distinguishes `ollama`, `fallback`, and `unreported` modes with actual `model`, `inference_ms`, `fallback_reason`, and structured suggestion.
- **Live Ollama check**: At verification time on the 8 GB VivoBook (`2,540 MB` free RAM), `http://127.0.0.1:11434/api/tags` was unreachable (daemon not running). Deterministic fallback (`mode="fallback"`, `fallback_reason="disabled"`) was verified end-to-end against real FastAPI and real browser-through-proxy tests.

## Compatibility Gaps (Backend Unmodified)

- No `title`, `objective`, `priority`, `owner`, or `cluster` scope on `Case` (`Start` enforces `extra="forbid"`).
- Root listing lives at `GET /api/v1/dashboard/investigations` (not `GET /api/v1/investigations`).
- Cancellation does not enforce per-case ownership checks (any `administrator`/`investigator` can cancel active cases).
- Risk, specialist, and evidence workspaces are integrated in Phase 5.5, and officer review & report exports are integrated in Phase 5.6; administration, audit, and dashboard summary workspaces remain capability-gated until Phase 5.7+.
