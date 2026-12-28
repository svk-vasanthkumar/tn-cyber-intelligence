# Phase 4.9 digital intelligence, correlation and relationship graph

Phase 4.9 replaces the digital intelligence placeholders with a frontend-only workspace backed by the central versioned LocalStorage mock database (`tnci.mock.database`). No requests are made to FastAPI, Ollama or external intelligence services. See [SPECIALIST_INTELLIGENCE.md](SPECIALIST_INTELLIGENCE.md) for Phase 4.12 investigation-scoped specialist analysis workspaces.

## Route inventory

| Route | Component | Permission | Notes |
|---|---|---|---|
| `/intelligence/indicators` | `IndicatorListPage` | `read` | Canonical repository, search, filters, sorting, pagination & CSV export |
| `/intelligence/indicators/:indicatorId` | `IndicatorDetailPage` | `read` | Tabbed detail view, occurrences, clusters, investigations & activity |
| `/intelligence/correlation` | `CorrelationPage` | `read` (`investigate` to run) | Cluster workspace, filters & idempotent correlation execution |
| `/intelligence/correlation/:clusterId` | `ClusterDetailPage` | `read` | Direct vs indirect relationships, supporting indicators & CSV export |
| `/intelligence/graph` | `RelationshipGraphPage` (lazy chunk) | `read` | Interactive `@xyflow/react` graph, accessible table alternative & JSON export |

## Indicator types and semantics

Supported canonical types match `src/types/domain/models.ts` and `src/services/mock/extraction.ts`:

`url`, `domain`, `ip_address`, `email`, `phone`, `upi`, `ethereum_candidate`, `bitcoin_candidate`, `social_profile`, `messaging_link`.

Three counts are intentionally kept distinct:

1. **Canonical indicators** (`db.indicators`): unique normalised `type:normalized` records.
2. **Stored occurrences** (`db.occurrences`): deduplicated per `complaintId:indicatorId` pair (not raw textual mention counts inside a narrative).
3. **Distinct linked complaints**: unique complaint IDs associated with an indicator.

All suspicious URLs, domains, emails, phones and payment handles are rendered **defanged and non-clickable** (e.g. `hxxps://phish-demo[.]example`). Regex extraction and correlation do not confirm ownership, validity or maliciousness.

## Deterministic correlation engine

`src/services/mock/correlation.ts` mirrors backend `CorrelationAgent` semantics:

1. Builds `indicatorId -> Set<complaintId>` and `complaintId -> Set<indicatorId>` indexes in a single pass over `db.occurrences`.
2. Selects **shared indicators** linked to at least `minComplaints` (default `2`) distinct complaints.
3. Builds complaint adjacency from shared canonical indicators and extracts **connected components** via BFS traversal.
4. Classifies intra-cluster relationships explicitly:
   - **Direct relationship**: two complaints share one or more canonical indicators (lists supporting indicator IDs).
   - **Indirect relationship**: two complaints belong to the same connected component through intermediate complaints with no direct shared indicator (shows shortest path via intermediate complaint references).
   - **Single-complaint indicators**: contextual only; never generate clusters or correlations.
5. Flags **high-frequency indicators** (linked to `>= 5` complaints, or `>= 25%` of complaints when total complaints `>= 8`) with non-accusatory review notices rather than silently deleting them or inventing criminal confidence scores.

Correlation does **not** group complaints by district or category alone, and never invokes an LLM or external service.

### Cluster identity and investigation safety

`reconcileClusters()` guarantees:

- Unchanged repeated runs preserve existing cluster IDs and report `created: 0, updated: 0, unchanged: N`.
- Exact-membership clusters with updated indicators keep their ID unless referenced by an existing investigation.
- Existing clusters referenced by any `Investigation` are **preserved intact** even if complaint membership shifts, preventing broken historical investigation or evidence references.
- `validate.ts` validates connected-component invariants: every complaint links to at least one indicator in the cluster, and every indicator links to at least two complaints in the cluster.

## Interactive relationship graph

Powered by `@xyflow/react` (`^13.1.0`, zero direct vulnerabilities) in its own lazy-loaded route chunk (`RelationshipGraphPage` JS `248.19 kB` / `82.63 kB` gzip; CSS `16.03 kB` / `2.71 kB` gzip).

- **Scopes**: `cluster` (default), `complaint`, `indicator`, and bounded `overview` (top 12 shared indicators).
- **Nodes**: `complaint`, `indicator` (subtype icon + label + defanged value), optional `cluster` and optional `investigation`. No suspect identities are inferred.
- **Edges**: `contains_indicator`, `in_cluster`, `references_scope`. No fabricated relationship strength or weighted line thickness.
- **Layout**: Deterministic layered column layout (complaints left, indicators center, clusters/investigations right); supports node dragging, zoom/pan, fit view, reset layout and minimap.
- **Limits**: Explicit cap of **150 visible nodes** and **300 visible edges** (`GRAPH_LIMITS`). When exceeded, an explicit warning banner is displayed and users are instructed to narrow scope/filters.
- **Accessibility**: Complete **Relationship table** view toggle provides a keyboard-accessible alternative with source, relationship type, defanged target, explanation and detail-panel inspection.

## Exports and security boundaries

- **Indicators CSV** (`downloadIndicatorsCsv`): filtered rows, defanged values, formula-injection sanitized (`=`, `+`, `-`, `@`, tab, CR prefixed with `'`), zero complaint narratives.
- **Relationships CSV** (`downloadRelationshipsCsv`): direct and indirect pairs with defanged supporting indicators, formula-injection sanitized.
- **Graph JSON** (`downloadGraphJson`): machine-readable nodes/edges explicitly marked `synthetic_preliminary_not_certified_evidence`.
- Optional SVG/PNG graph image export is omitted in this phase to avoid fragile canvas-to-image serialization across custom fonts and browsers.
- Every export records a single `export` audit event referencing the authenticated officer ID/role without raw narratives.

## Permissions and audit integration

Reuses `allows(role, permission)` from `src/services/mock/permissions.ts`:

- `read`: all four roles may browse indicators, clusters, graph and export synthetic summaries.
- `investigate`: **Administrator** and **Investigator** may execute `correlation.run()`. **Reviewer** and **Analyst** remain read-only and receive `403` on direct service calls.
- Audit actions recorded: `correlate` (safe count summary), `export` (kind + record count). Failed/denied audit records are hidden from non-admin detail views.

## Cross-module integration

- Complaint details ([COMPLAINTS.md](COMPLAINTS.md)) link extracted indicators to `/intelligence/indicators/:id`, clusters to `/intelligence/correlation/:id`, and provide a complaint-focused **Open graph** action.
- Phase 4.7 dashboards automatically refresh canonical/occurrence/shared/cluster aggregates via the existing database revision subscription.

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:intelligence
npm.cmd run test:complaints
npm.cmd run test:dashboard
npm.cmd run test:auth
npm.cmd run test:mock
npm.cmd run test:shell
npm.cmd run test:showcase
```

`tests/intelligence.mjs` verifies the deterministic `A—X—B—Y—C` / isolated `D` correlation fixture, indicator repository/detail/defanging/export, correlation run idempotency, cluster details, React Flow graph canvas, accessible relationship table, JSON/CSV exports, RBAC (`403`), audit attribution, dark mode, enlarged Tamil across 6 viewports (`1920`–`390` px), zero external/API requests and axe-core WCAG 2.1 AA scans.

## Future backend integration and limitations

- Backend `GET /api/v1/indicators/` returns occurrence-shaped rows; an adapter will group canonical values.
- Backend `GET /api/v1/correlation/graph` returns `{ nodes, edges }` for `contains_indicator` only; cluster/investigation contextual overlays remain prototype-side enrichments.
- Backend has no persisted `correlation.run` endpoint or cluster reconciliation store in the current OpenAPI snapshot.
- Investigation links now navigate to Phase 4.10 investigation details and creation wizard (see [INVESTIGATIONS.md](INVESTIGATIONS.md)).
- Formal accessibility certification and full-stack verification remain deferred.

## API Mode (Phase 5.3)

- When `VITE_DATA_MODE=api`, `/intelligence/indicators`, `/intelligence/indicators/:indicatorId`, `/intelligence/correlation`, `/intelligence/correlation/:clusterId`, and `/intelligence/graph` connect directly to FastAPI (`GET /api/v1/indicators/`, `POST /api/v1/indicators/extract/{id}`, `POST /api/v1/correlation/extract-pending`, `GET /api/v1/correlation/{shared-indicators,clusters,graph}`).
- Backend indicators are occurrence-level rows; client grouping counts distinct complaints strictly from the loaded page. Backend clusters are computed dynamically on read (`review_status: "unreviewed"`). See [API_INTELLIGENCE.md](API_INTELLIGENCE.md).
