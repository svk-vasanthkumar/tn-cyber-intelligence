# Backend Integration Plan (Phase 5 Preparation)

Verified read-only against `backend/main.py`, `backend/app/api/*.py`, `backend/app/core/security.py`, `backend/app/core/config.py`, `backend/app/agents/*.py`, and `docs/openapi.json`.

**Verified operation count:** **37** backend API operations across **35** paths (36 `@router.*` handlers + 1 `@app.get("/")` in `backend/main.py`). No backend files were modified.

## Readiness Classifications

1. **Directly supported**: Endpoint exists with matching semantics.
2. **DTO conversion required**: Endpoint exists; ID types, pagination, or field names must be mapped.
3. **Combine endpoints**: Frontend view joins multiple backend reads.
4. **Prototype-only**: No matching backend endpoint in current snapshot.
5. **Proposed backend change**: Requires explicit approval before changing FastAPI/SQLite.

## Key Backend-to-Frontend Mapping & Gaps

| Area | Backend Operations | Classification | Required DTO / Integration Notes |
|---|---|---|---|
| System root & health | `GET /`, `GET /api/v1/health` | DTO conversion | Map readiness response; do not show synthetic `db.system` rows in real mode. |
| Auth & officers | `POST /auth/login`, `POST /auth/logout`, `POST /auth/officers` | DTO conversion + Prototype-only | Backend uses Argon2id + bearer tokens (`TN_TOKEN_MINUTES`, default 60m). **Prototype-only:** officer list/detail/edit/role-change/deactivate/password-reset/last-admin/sessionVersion. **Proposal:** add admin officer management endpoints if required in Phase 5. |
| Complaints | `POST /complaints/`, `GET /complaints/`, `GET /complaints/{complaint_id}` | DTO conversion | Map `reference` ↔ `complaint_ref`, string ID ↔ integer `complaint_id`, `offset` ↔ `skip`. `district` and `language` are frontend-local metadata unless added to backend schema. Editing has no backend endpoint. |
| Bulk uploads | `POST /uploads/complaints` | DTO conversion | Switch from local CSV/XLSX parser (`1,000`-row mock limit) to `multipart/form-data` (`5 MB` / `5,000` rows on backend). |
| Indicators | `POST /indicators/extract/{complaint_id}`, `GET /indicators/` | DTO conversion | Backend rows are occurrence-shaped with numeric IDs; client adapter must group canonical indicators or propose a canonical endpoint. |
| Correlation | `POST /correlation/extract-pending`, `GET /shared-indicators`, `GET /clusters`, `GET /graph` | Combine endpoints | `correlation.run` is prototype-only; map graph response to React Flow node/edge DTO. |
| Specialist analysis | `POST /analysis/{website,domain,infrastructure,payment}`, `GET /llm/health`, `POST /llm/analyze` | DTO conversion | Direct offline/local endpoints exist. Never call external URLs or assume Ollama is loaded. |
| Investigations | `POST /investigations`, `GET /investigations/{uid}`, `/agents`, `/results`, `/cancel` | DTO conversion | Backend accepts complaint ID only (cluster-scoped investigations are prototype-only). Separate creation (`202`) from execution progress polling. |
| Risk & evidence | `GET /complaints/{cid}/risk-history`, `GET/POST /investigations/{uid}/evidence`, `GET /evidence/{eid}/{verify,download}` | DTO conversion | Phase 4.13 already matches backend 18-flag weights and `25/50/75` thresholds. Handle binary evidence downloads via authenticated `fetch` → `Blob`. |
| Officer review | `POST /investigations/{uid}/review` | DTO conversion + Proposals | Backend supports `approved` and `returned` with fresh SHA-256 verification. **Prototype-only:** `rejected`, submission metadata, manual checklist, review revisions, and mandatory self-review prohibition. **Recommendation:** preserve self-review prohibition server-side in Phase 5 rather than weakening UI rules. |
| Reports | `GET /investigations/{uid}/report`, `/report.pdf` | DTO conversion | Backend stores single report per case; versioned immutable snapshots (`preliminary`, `officer-reviewed`, `rejected-summary`) are prototype-only. Use backend PDF endpoint for shaped Tamil PDF rendering. |
| Audit & dashboard | `GET /audit`, `GET /dashboard`, `GET /dashboard/investigations` | DTO conversion | Map bounded arrays to `Page<T>`; adapt `since` vs IST date ranges and district/category facets. Audit CSV/JSON exports are client-side or proposed server-side. |
| Notifications & prototype controls | None | Prototype-only | No backend notification table, reset endpoint, or simulation scenario config. Hide prototype controls completely in real backend mode. |

## Proposed Phase 5 Adapter Architecture

```text
React Pages → Existing Service Contracts (src/services/contracts/service.ts)
           → Adapter Factory (explicit env: VITE_DATA_MODE=mock | api)
             ├── mockAdapter  (existing LocalStorage mock services)
             └── apiAdapter   (FastAPI HTTP client, typed DTO mappers, AbortController)
```

### Non-Negotiable Phase 5 Rules
1. **Explicit mode selection**: No silent fallback from real FastAPI failures to synthetic mock data.
2. **Typed DTO boundaries**: Validate server payloads at the adapter edge; keep `ServiceError` normalization consistent.
3. **Security transport**: Use server-issued session tokens or HttpOnly cookies; enforce authorization on FastAPI, never trusting client role claims.
4. **Binary & multipart flows**: Dedicated handlers for CSV/XLSX multipart upload, authenticated evidence Blob download, and shaped server PDF download.
5. **Preserve officer governance**: Never weaken self-review prohibition or fresh SHA-256 approval verification when connecting to the backend.

## Phase 5.1 Integration Status

- **Completed (Phase 5.1)**: Runtime configuration (`src/config/runtime.ts`), Vite `/api/v1` dev proxy, typed Fetch HTTP client (`src/services/http/client.ts`), error normalization (`errors.ts`), `TokenProvider` foundation (`tokenProvider.ts`), runtime-validated `GET /api/v1/health` DTO/mapper, `API_CAPABILITIES` registry, mode-isolated adapter factory, and `/connection` status workspace. See [API_CLIENT.md](API_CLIENT.md) and [DATA_MODES.md](DATA_MODES.md).
- **Completed (Phase 5.2)**: Real authentication (`POST /api/v1/auth/login`, `POST /api/v1/auth/logout`), `auth` DTOs/mapper, memory-only `ApiSessionManager` (`sessionEpoch` stale-`401` guard), mode-aware `useAuth` & `AuthGuards`, login page integration, `ApiWorkspaceLanding`, and `CapabilityGate`. See [API_AUTHENTICATION.md](API_AUTHENTICATION.md).
- **Completed (Phase 5.3)**: Complaints (`GET/POST /complaints/`, `GET /complaints/{id}`), multipart bulk upload (`POST /uploads/complaints`), indicator extraction & listing (`POST /indicators/extract/{id}`, `GET /indicators/`), and correlation/graph (`POST /correlation/extract-pending`, `GET /correlation/{shared-indicators,clusters,graph}`). See [API_COMPLAINTS.md](API_COMPLAINTS.md) and [API_INTELLIGENCE.md](API_INTELLIGENCE.md).
- **Completed (Phase 5.4)**: Asynchronous investigation lifecycle (`POST /investigations` `202`, `GET /{uid}`, `/{uid}/agents`, `/{uid}/results`, `/{uid}/cancel`, `GET /dashboard/investigations`), LangGraph 10-agent monitoring, 2.5s polling, idempotent `request_key`, cooperative cancellation, and AI fallback mode reporting. See [API_INVESTIGATIONS.md](API_INVESTIGATIONS.md) and [API_AGENT_EXECUTION.md](API_AGENT_EXECUTION.md).
- **Completed (Phase 5.5)**: Persisted specialist intelligence (reusing `GET /investigations/{uid}/results`), risk history (`GET /complaints/{cid}/risk-history`), and evidence manifest/verify/download (`GET /investigations/{uid}/evidence`, `GET /evidence/{eid}/{verify,download}`). See [API_SPECIALIST_INTELLIGENCE.md](API_SPECIALIST_INTELLIGENCE.md), [API_RISK_ASSESSMENT.md](API_RISK_ASSESSMENT.md), and [API_EVIDENCE.md](API_EVIDENCE.md).
- **Completed (Phase 5.6)**: Officer review decisions (`POST /investigations/{uid}/review`), dynamic JSON/PDF report exports (`GET /investigations/{uid}/report`, `GET /investigations/{uid}/report.pdf`), sequential evidence verification, `%PDF-` signature validation, and Tamil PDF shaping check (**26 / 37** operations integrated). See [API_OFFICER_REVIEW.md](API_OFFICER_REVIEW.md) and [API_REPORTS.md](API_REPORTS.md).
- **Phase 5.7**: Connected officer creation, audit listing, and dashboard summary raise the direct total to **29 / 37**. System monitoring reuses health. See [API_MAPPING.md](API_MAPPING.md) for the compatibility register and Phase 5.8 evidence upload handoff.

The [Phase 5.8 verification ledger](API_VERIFICATION_LEDGER.md) records the current evidence for all 37 operations. Exhaustive route verification (**49** routes × **5** sessions = **245/245**) and invalid-identifier verification (**41/41** across **17** parameterized routes) are recorded in [API_ROUTE_VERIFICATION.md](API_ROUTE_VERIFICATION.md), closing Phase 5.8 and Phase 5 integration acceptance (**30/37** direct operations, **30/30** applicable, **47/47** aggregate frontend checks passed after fixing stale artifact action state in `ConnectedEvidenceDetailPage`, commit `fba9af2`). Comprehensive endpoint runtime coverage and live Ollama evaluation remain part of Phase 6; production hardening belongs to Phase 7. Production readiness is not claimed.
