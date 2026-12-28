# Real FastAPI LangGraph Agent Monitoring (Phase 5.4)

Phase 5.4 connects `/investigations/agents` to real persisted LangGraph execution rows returned by `GET /api/v1/investigations/{uid}/agents`.

## Verified Ten-Agent Pipeline (`backend/app/services/workflow.py`)

1. `complaint` (core; failure marks case `failed`)
2. `indicators` (core; failure marks case `failed`)
3. `correlation` (core)
4. `website` (conditional: URL indicators present)
5. `domain` (conditional: domain/IP indicators present)
6. `payment` (conditional: UPI/crypto indicators or payment keywords)
7. `context` (core; supports `ollama` or deterministic `fallback`)
8. `risk` (core)
9. `evidence` (core)
10. `report` (core)

## Status Mapping & Honest Progress

- Backend `Execution` DTO: `{ name, status ("running" | "completed" | "failed" | "timeout"), started_at, attempts, elapsed_ms | null }`.
- Conditional steps with no persisted `Step` row are labeled **`Not reported`** — never falsely marked skipped or completed.
- Progress counts are phrased strictly as: `X of 10 agent steps recorded as terminal (Y completed, Z failed/timeout, W not reported).`

## Polling Behavior

- Conservative **2.5-second** polling loop for active (`queued`/`running`) investigations on both `ConnectedInvestigationDetailPage` and `ConnectedAgentMonitorPage`.
- Prevents overlapping requests (`inFlightRef`), pauses while `document.hidden`, stops on terminal states, unmount, logout, or account switch.
- Preserves last confirmed snapshot with a stale-data notice on transient polling failures.

## Verification

- Fixture HTTP suite: `npm run test:api-agents-client`
- API-mode browser suite: `npm run test:api-agents`
- **Real isolated FastAPI test**: All 10 agents executed and persisted in `agent_runs` (`cases=1, agent_runs=10`).
- **Real browser-through-Vite-proxy smoke test**: Passed end-to-end (`steps=10/10`, `mode=fallback`, `mockDb=null`, `15s`).
