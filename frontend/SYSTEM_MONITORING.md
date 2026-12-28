# Phase 4.15 System Status, Diagnostics & Workspace Completion

Phase 4.15 completes the `/admin/system` operational diagnostics workspace alongside enhanced personal settings (`/settings`), recipient-scoped notifications (`/notifications`), and the bilingual Help Centre (`/help`).

## Three Distinct Information Layers

`/admin/system` explicitly separates:

1. **Simulated service health**: Reads the 8 synthetic records from `db.system` (`workspace`, `storage`, `complaints`, `correlation`, `investigation`, `evidence`, `reporting`, `local-ai`). Every record is labeled **Simulated** — zero live network health checks are executed.
2. **Actual browser diagnostics**: Probes only verifiable browser capabilities (`LocalStorage`, `Web Crypto`, `Web Locks`, and approximate `navigator.storage.estimate()` when supported). **No fabricated CPU, GPU, RAM, disk, latency, SQLite, FastAPI uptime, or Ollama process metrics are displayed.**
3. **Read-only configured target environment**: Verified from read-only backend source:
   - `backend/app/agents/context.py`: model `tn-cyber-ai`, endpoint `127.0.0.1:11434`, timeout `45s` (`1–120s`), keep-alive `0s` (`0–300s`), `num_ctx: 2048`, `num_thread: 4`, `num_predict: 512`, `num_gpu: 0`, `temperature: 0.1`, `MAX_INPUT_BYTES: 1152`, non-blocking `threading.Lock`, deterministic fallback.
   - `backend/app/core/config.py`: `API_PREFIX = "/api/v1"`, upload limit `5 MB` / `5,000` rows, allowed `.csv` / `.xlsx`, default token TTL `60 min`.
   - `src/services/mock/workflowDefinition.ts`: authoritative 10-agent sequential registry (`complaint → indicators → correlation → website → domain → payment → context → risk → evidence → report`).

## Database & Prototype Controls

- Displays schema version, serialized UTF-16 byte size (distinct from browser quota estimate), validation/writability state, and live record counts via `databaseInfo()`.
- Reuses `PrototypeData.tsx` directly — no duplicate simulation settings store.
- `prototype.reset()` invokes `cancelAllActiveTimers()` in `executionCoordinator.ts` before and after reset to prevent late execution writes from restoring records after reset.

## Personal Settings, Notifications & Help Centre

- **`/settings`**: Displays read-only personal account metadata (name, username, ID, role, status) and clarifies that self-service role elevation, profile editing, and password changes are unsupported in the prototype. Admin-only `PrototypeData` remains hidden from non-admin roles.
- **`/notifications`**: Preserves recipient-scoped isolation and adds search, read/unread/all status filter, category filter (`investigation`, `review`, `complaint`, `cluster`, `report`), and IST timestamps.
- **`/help`**: Searchable bilingual (English & Tamil) accordion help centre covering workflows, roles, PDF/Tamil print-to-PDF guidance, error codes, and troubleshooting. Admin-only operational topics are hidden from non-admin roles.

## Test Coverage

Covered by `npm run test:system` (`frontend/tests/system.mjs`).

## Connected system monitoring

API mode displays measured backend health and the backend-reported local AI check. See [Connected system monitoring](API_SYSTEM_MONITORING.md).
