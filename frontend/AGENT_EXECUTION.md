# Phase 4.11 ten-agent execution simulation and live monitoring

Phase 4.11 implements a complete frontend-only simulation of the verified ten-agent backend LangGraph investigation workflow backed exclusively by the central versioned LocalStorage mock database (`tnci.mock.database`). No real AI inference (Ollama), live website access, DNS/WHOIS lookup, payment verification or FastAPI requests occur.

## Verified backend-to-frontend workflow mapping

Verified in read-only mode against `backend/app/services/workflow.py`, `backend/app/models/workflow.py`, `backend/app/agents/context.py`, and `backend/app/agents/payment.py`:

| Order | Agent ID | Display name (EN) | Backend reference | Required / Conditional | Retryable | Fallback | Deferred UI phase |
|---:|---|---|---|---|---|---|---|
| 1 | `complaint` | Complaint Intake | `workflow.py:complaint` | Required (terminal on failure) | No | No | — |
| 2 | `indicators` | Indicator Extraction | `agents/extraction_agent.py` | Required (terminal on failure) | No | No | — |
| 3 | `correlation` | Cross-Complaint Correlation | `services/correlation_service.py` | Always runs | No | No | — |
| 4 | `website` | Website Inspection | `agents/website.py` | Conditional (`hasUrl`) | Yes | No | Phase 4.12 |
| 5 | `domain` | Domain Enrichment | `agents/domain.py` | Conditional (`hasHost`) | Yes | No | Phase 4.12 |
| 6 | `payment` | Payment Analysis | `agents/payment.py` | Conditional (`hasPaymentSignal`) | Yes | No | Phase 4.12 |
| 7 | `context` | Contextual AI Analysis | `agents/context.py` | Always runs | Yes | Yes | Phase 4.12 |
| 8 | `risk` | Risk Assessment | `agents/risk.py` | Always runs | No | No | Phase 4.13 |
| 9 | `evidence` | Evidence Collection | `services/evidence.py` | Always runs | No | No | Phase 4.13 |
| 10 | `report` | Report Synthesis | `services/reports.py` | Always runs | No | No | Phase 4.14 |

The backend graph uses sequential conditional edges (`StateGraph(Cursor)` with `advance()`) with **no parallel branches**. If `complaint` or `indicators` fails, the graph routes directly to `END` and sets investigation status to `failed`. Failures in optional or downstream stages record the failure and continue, ending as `partial`. Local AI unavailability or timeout in `context` uses deterministic fallback metadata rather than fatal failure.

## Architecture

```
src/services/mock/
  workflowDefinition.ts     # Single authoritative 10-agent registry & timing/scenario helpers
  executionHandlers.ts      # Deterministic read-only handlers (no external calls, no unrelated mutations)
  executionCoordinator.ts   # Persistent transactional coordinator, recovery, cross-tab Web Locks & cancellation
src/features/investigations/agents/
  StartExecutionDialog.tsx  # Offline confirmation modal with admin-only per-run scenario override
  ExecutionSummary.tsx      # 8 summary cards separating processed progress from succeeded progress
  AgentExecutionPipeline.tsx# Keyboard-accessible 10-agent sequence with icon + text statuses
  AgentWorkflowGraph.tsx    # React Flow conditional workflow graph + accessible table alternative
  AgentDetailPanel.tsx      # Safe metadata, fallback/skip reasons, warnings & deferred notices
  ExecutionTimeline.tsx     # Filterable IST execution event timeline
  hooks/useExecutionMonitor.ts # Revision-subscribed monitor hook with bootstrap recovery
  AgentMonitorPage.tsx      # Lazy-loaded /investigations/agents?investigationId=... workspace
src/styles/agents.css       # Responsive light/dark/Tamil/reduced-motion styles
```

## Contract preservation and service operations

- `services.investigations.start(scope, actor, config?)` is **preserved** as queued investigation creation (`0` executions).
- `services.investigations.execute(id, actor, options?)` starts execution on an eligible `queued` investigation atomically via `executionCoordinator.startExecution()`.
- `services.investigations.cancel(id, actor, reason?)` cancels active timers immediately and transitions `running`/`waiting` rows to `cancelled` while retaining already completed/failed/skipped rows.
- `services.agents.monitor(investigationId)` returns the joined snapshot, workflow metadata, role-gated capability flags (`canStart`, `canCancel`) and IST timeline events.
- `services.agents.workflow()` exposes `WORKFLOW_AGENTS`.
- `services.agents.recover()` resumes active `executionRun`-tracked investigations after browser refresh (idempotent, serialized via Web Locks, guarded by `runId` + `expectedAgent`).

Legacy seeded `INV-10` (status `running`, no `executionRun`) remains honest and displays an explicit notice that it predates coordinator execution tracking.

## Deterministic scenarios

Integrated directly with **Settings → Prototype Data** (`MockConfig['scenario']`):

- **`normal`**: all eligible agents complete; conditional agents skip when their signal is absent.
- **`ai-unavailable`**: `context` completes with `executionMode: 'fallback'` and `fallbackReason: 'model_unavailable'`.
- **`ai-timeout`**: `context` retries (`attempts: 2`) and completes with `executionMode: 'fallback'` and `fallbackReason: 'timeout'`.
- **`recoverable-failure`**: `correlation` fails; downstream agents continue; investigation finishes as `partial`.
- **`terminal-failure`**: required `indicators` step fails; downstream agents are marked `skipped` (`prerequisite_failed`); investigation finishes as `failed`.
- **`insufficient-source`**: skips `website`, `domain` and `payment` (`insufficient_source_data`) and warns without fabricating values.

Administrators may override the scenario per run inside `StartExecutionDialog`; investigators always inherit the configured global scenario.

## Permissions, audit and notifications

- Reuses `allows(role, permission)` from `src/services/mock/permissions.ts`.
- **Administrator**: start or cancel eligible executions; per-run prototype scenario override.
- **Investigator**: start or cancel only investigations they own (`403` otherwise).
- **Reviewer / Analyst**: read-only monitoring (`403` on mutations).
- Audit records log `execution-start`, `execution-complete`, `execution-partial`, `execution-failed` and `cancel` without copying full narratives.
- Exactly one terminal notification (`executionCompleted` | `executionPartial` | `executionFailed` | `executionCancelled`) is emitted per `runId`, linking directly to `/investigations/:id`.

## Timing

- Default simulated duration across all 10 agents is approximately **11.9 seconds** (`900–1800 ms` per step).
- Setting `localStorage['tnci.mock.executionSpeed'] = 'fast'` enables deterministic `35–45 ms` steps for automated browser verification without changing API latency settings.

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:agents
```

`tests/agents.mjs` verifies legacy `INV-10` notice, workflow graph + accessible table, `INV-11` start confirmation and full 10-agent normal completion, single notification/audit emission, zero fabricated risk/evidence records, `404` handling, `ai-unavailable` fallback, `ai-timeout` retry fallback, `recoverable-failure` (`partial`), `terminal-failure` (`failed` + skipped downstream), `insufficient-source`, mid-run refresh recovery and officer cancellation, analyst read-only RBAC, dark mode, enlarged Tamil (`115%`) across 6 widths (`1920`–`390` px), axe-core WCAG 2.1 AA scans and zero external/API requests.

## Scope boundaries

- Phase 4.12 specialist intelligence workspaces (`website`, `domain`, `payment`, `context`) are documented in [SPECIALIST_INTELLIGENCE.md](SPECIALIST_INTELLIGENCE.md).
- Phase 4.13 risk assessment and digital evidence management are documented in [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md) and [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md).
- Phase 4.14 human-in-the-loop officer review and investigation report generation are documented in [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md).
- Phase 4.15 prototype reset safety calls `cancelAllActiveTimers()` before and after database reset to stop late execution writes. Deactivating an officer invalidates their active session without silently cancelling or reassigning already running synthetic executions. See [ADMINISTRATION.md](ADMINISTRATION.md) and [SYSTEM_MONITORING.md](SYSTEM_MONITORING.md).

## API Mode (Phase 5.4)

- When `VITE_DATA_MODE=api`, `/investigations/agents` displays real persisted `agent_runs` rows from `GET /api/v1/investigations/{uid}/agents` with the verified ten-agent LangGraph workflow graph and honest `Not reported` labeling for absent conditional rows. See [API_AGENT_EXECUTION.md](API_AGENT_EXECUTION.md).
