# Phase 4.10 investigation management workspace

Phase 4.10 replaces the investigation placeholders with a frontend-only investigation management workspace backed exclusively by the central versioned LocalStorage mock database (`tnci.mock.database`). New investigations start **queued** with zero executed agents; Phase 4.11 adds simulated ten-agent execution and live monitoring via [AGENT_EXECUTION.md](AGENT_EXECUTION.md). No real AI inference, website inspection, DNS/WHOIS lookup, payment check or Ollama call occurs.

## Route inventory

| Route | Component | Permission | Notes |
|---|---|---|---|
| `/investigations` | `InvestigationListPage` | `read` | Search, filters, sorting, pagination & status statistics |
| `/investigations/new` | `InvestigationCreatePage` | `investigate` | 4-step creation wizard with `?source=` & `?id=` preselection |
| `/investigations/:investigationId` | `InvestigationDetailPage` | `read` | 6-tab detail workspace, historical summaries & safe cancel |

## Source selection, eligibility and scope snapshots

- **Complaint source** (`scope: { kind: 'complaint', complaintId }`): aligns with backend `POST /api/v1/investigations`.
- **Cluster source** (`scope: { kind: 'cluster', clusterId }`): **prototype-only** capability; displays an explicit notice that the current backend snapshot accepts a single `complaint_id`.
- **Eligibility notices**: pending indicator extraction and zero-indicator sources display explicit warnings without running silent extraction or fabricating indicators.
- **Scope snapshot** (`scopeSnapshot`): captures `capturedAt`, `sourceKind`, `sourceId`, `complaintIds` and `indicatorIds` at creation time without copying full complaint narratives. Later changes to source indicators surface a diff notice instead of silently rewriting historical investigation scope.
- **Optional prototype metadata**: `title` (<= 160 chars), `objective` (<= 2,000 chars), `priority` (`standard` | `elevated` | `urgent` — explicitly distinct from automated risk classification), and `cancellationReason` (<= 500 chars). All fields are optional so existing seed records require no migration.

## Duplicate prevention and lifecycle

- Supported execution statuses match the domain and backend: `queued`, `running`, `completed`, `partial`, `failed`, `cancelled`.
- **Execution status**, **preliminary risk assessment**, **officer review status** and **report availability** are displayed separately in both the repository and detail page. Missing risk always displays `Not assessed` — never zero risk.
- **Duplicate prevention**: `investigations.start()` checks for an existing active (`queued` or `running`) investigation on the same scope inside `transact()` and rejects duplicates with `409 Conflict` (`resource: existing.id`). Completed/partial/failed/cancelled historical cases do not block legitimate reinvestigation.
- **Creation guarantee**: newly created investigations always start as `queued` with `0` agent executions, `0` findings, `null` risk and `0` evidence records.

## Safe cancellation

`investigations.cancel(id, actor, reason?)` enforces:

- `investigate` permission (`administrator` or `investigator`).
- Ownership check: investigators may cancel only their own investigations; administrators may cancel any eligible investigation (`403` otherwise).
- Status check: only `queued` or `running` investigations may be cancelled (`409` otherwise).
- Confirmation modal with optional cancellation reason stored in `cancellationReason`.
- Historical findings and evidence are retained. Unrestricted investigation deletion is not exposed.

## Permissions and audit integration

Reuses `allows(role, permission)` from `src/services/mock/permissions.ts`:

- **Administrator / Investigator**: browse, create queued investigations, cancel eligible investigations (admin: any; investigator: own).
- **Reviewer / Analyst**: read-only access to investigations, source records, historical executions and preliminary findings; mutations rejected with `403`.
- Safe audit events record `queue` and `cancel` actions attributed to the authenticated officer without copying full complaint narratives. Non-admin timelines exclude failed/denied audit records and unpermitted review details.

## Cross-module integration

- [COMPLAINTS.md](COMPLAINTS.md): complaint detail pages provide **New investigation** (preselected complaint) and link existing investigations to `/investigations/:id`.
- [INTELLIGENCE.md](INTELLIGENCE.md): cluster detail pages provide **New investigation** (preselected cluster), indicator/cluster pages link related investigations, and graph investigation nodes navigate to `/investigations/:id`.
- [DASHBOARD.md](DASHBOARD.md): dashboards automatically refresh investigation counts/distributions via database revision subscriptions and link investigation references to `/investigations/:id`.
- [SPECIALIST_INTELLIGENCE.md](SPECIALIST_INTELLIGENCE.md): the Findings tab links directly to `/investigations/:id/intelligence` and the four specialist workspaces (`website`, `domain`, `payment`, `context`).
- [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md) and [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md): the Risk & Evidence tab links directly to `/investigations/:id/risk` and `/evidence?investigationId=:id`.
- [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md): eligible completed/partial investigations expose **Submit for review**, review links, and versioned report generation.

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:investigations
npm.cmd run test:intelligence
npm.cmd run test:complaints
npm.cmd run test:dashboard
npm.cmd run test:auth
npm.cmd run test:mock
npm.cmd run test:shell
npm.cmd run test:showcase
```

`tests/investigations.mjs` verifies repository loading, status/filter/sort/paging, historical seeded agent/findings/risk/evidence display, 404 handling, 4-step wizard (complaint & cluster preselection, back preservation, acknowledgement gate), duplicate active `409` guard, honest queued empty states, cancellation modal + reason, cross-links, dashboard live updates, RBAC (`403`), audit attribution, dark mode, enlarged Tamil across 6 widths (`1920`–`390` px), zero backend/external requests and axe-core WCAG 2.1 AA scans.

## Future backend integration and limitations

- Backend `POST /api/v1/investigations` accepts `complaint_id` (plus optional `websites`, `domains`, `request_key`); `cluster` scope, `title`, `objective`, `priority`, `scopeSnapshot` and `cancellationReason` are prototype-only extensions.
- Ten-agent workflow execution, live specialist enrichment, risk scoring, evidence verification, officer review workflows and report exports belong to Phase 4.11 and later phases.
- Formal accessibility certification and full-stack verification remain deferred.

## API Mode (Phase 5.4)

- When `VITE_DATA_MODE=api`, `/investigations`, `/investigations/new`, and `/investigations/:investigationId` connect to FastAPI (`POST /api/v1/investigations`, `GET /dashboard/investigations`, `GET /{uid}`, `/{uid}/agents`, `/{uid}/results`, `POST /{uid}/cancel`).
- Execution is asynchronous (`202 queued`) with `request_key` idempotency, 2.5s polling, cooperative cancellation, and honest AI mode display (`ollama` vs `fallback`). See [API_INVESTIGATIONS.md](API_INVESTIGATIONS.md).
