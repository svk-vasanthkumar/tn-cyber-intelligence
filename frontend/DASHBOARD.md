# Phase 4.7 role-specific operational dashboards

The shared `/dashboard` route dispatches to four role-specific operational dashboards inside the existing application shell:

- **Administrator (`AdministratorDashboard`)** — Operational oversight of accounts, simulated system service health, investigations, audit activity, eligible pending reviews, cases requiring attention and prototype database counts.
- **Investigator (`InvestigatorDashboard`)** — Complaint processing, personal investigation ownership (`ownedInvestigations`), pending indicator extraction, active/terminal investigation states, agent execution statuses, recent evidence and progress tracking.
- **Reviewer (`ReviewerDashboard`)** — Eligible pending review queue (excluding self-owned and already reviewed cases), preliminary high/critical risk highlights, review decision history, evidence integrity warnings and available reports. Review decisions remain in the dedicated `/reviews` workflow.
- **Analyst (`AnalystDashboard`)** — Read-only intelligence exploration separating unique canonical indicators from indicator occurrences, correlation cluster sizes, district and category trends, preliminary risk distribution and shared indicator relationships.

All data derives from the central versioned LocalStorage mock database (`tnci.mock.database`) via `services.dashboard.summary(filter?)`. No separate per-dashboard datasets, backend calls or Ollama calls are used.

## Architecture

```
src/features/dashboard/
  DashboardPage.tsx                # Shared /dashboard container & role dispatcher
  AdministratorDashboard.tsx
  InvestigatorDashboard.tsx
  ReviewerDashboard.tsx
  AnalystDashboard.tsx
  components/
    DashboardHeader.tsx            # Role title, officer identity, IST date, refresh & source badge
    DashboardFilterBar.tsx         # Role-scoped IST date range & facet filters
    DashboardStatCard.tsx          # Metric card with optional link, note & unavailable state
    DashboardQuickActions.tsx      # Permission-filtered navigation shortcuts
    DashboardActivityList.tsx      # Role-scoped audit/activity list
    DashboardStates.tsx            # Empty, error (no fallback zeros) & skeleton states
  charts/
    chartTheme.ts                  # Light/dark theme tokens & reduced-motion hook
    ChartCard.tsx                  # Shared card wrapper with Chart/Table view toggle
    TrendAreaChart.tsx             # Recharts area/line trend chart
    CategoryBarChart.tsx           # Vertical & horizontal interactive bar chart
    DistributionDonutChart.tsx     # Interactive donut chart with non-color-only legend
  hooks/
    useDashboardData.ts            # Session-scoped query hook with stale-request guard
  utils/
    format.ts                      # IST formatting, locale numbers & custom range validation
src/services/mock/dashboard.ts     # Pure IST-aware aggregation & filter normalization
src/styles/dashboard.css           # Responsive government design-system dashboard styles
```

The root `<h1>` remains `Dashboard` (`முகப்புப் பலகை` in Tamil) for route consistency, with the role-specific workspace title rendered immediately below as `<h2>`.

## Permission integration

Permissions reuse `allows(role, permission)` from `src/services/mock/permissions.ts` without a separate dashboard permission system:

- `adminStats` (officer accounts, audit events, system service inventory and prototype database counts) is returned by the service layer only when `allows(officer.role, 'administer')` is true; otherwise `null`.
- `eligiblePendingReviews`, `priorityReviewQueue`, `recentReviews` and review aggregates are returned only when `allows(officer.role, 'review')` is true, and always exclude investigations owned by the current officer (`investigatorId === officer.id`) as well as non-terminal or already reviewed cases.
- `recentActivity` never exposes restricted audit types (`authentication`, `prototype`, `officer` or denied events) to non-administrator roles and includes `review` events only when `allows(officer.role, 'review')` is true.
- Quick actions filter strictly through `moduleById(id).permission`.
- Reviewer dashboards contain zero review mutation controls; Analyst dashboards contain zero mutation controls.

## Metric definitions and aggregation rules

All counts are computed directly from stored records in `src/services/mock/dashboard.ts`:

- **Unique digital indicators** (`totalIndicators`): canonical `DigitalIndicator` count (`db.indicators.length` when unfiltered; unique indicators linked to matching occurrences when filtered).
- **Indicator occurrences** (`indicatorOccurrences`): total `IndicatorOccurrence` rows across matching complaints (kept distinct from unique canonical indicators).
- **Simulated execution updates**: dashboards automatically refresh investigation counts, `byAgentStatus`, risk distribution, evidence counts, review queue counts and report counts via database revision subscriptions. See [AGENT_EXECUTION.md](AGENT_EXECUTION.md), [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md), [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md), [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md).
- **Assigned complaints** (`assignedComplaints`): returns `null` (`—`) with an explicit note because the current complaint schema does not record an officer assignee.
- **Personal workload** (`ownedInvestigationsCount`, `ownedInvestigations`): filtered to `investigation.investigatorId === officer.id`.
- **Active investigations** (`activeInvestigationsCount`): `queued` + `running`. Queued investigations are never counted as completed.
- **Completed or partial** (`completedOrPartialCount`): `completed` + `partial`.
- **Investigations awaiting review** (`investigationsAwaitingReview`): terminal investigations without a review record across all officers (pipeline awareness for investigators).
- **Eligible pending reviews** (`eligiblePendingReviews`, mirrored in `pendingReviews` for backward compatibility): terminal, unreviewed investigations where `investigatorId !== officer.id`, returned only for roles with `review` permission.
- **Returned / correction** (`returnedReviews`): reviews with decision `'returned'`.
- **Evidence integrity**: counts by `'unchecked'`, `'verified'` and `'modified'`.
- **Risk scores and findings**: reflect existing `RiskAssessment` and `AgentFinding` records and are explicitly labeled preliminary and subject to officer verification.
- **Simulated service health**: reflects mock `db.system` records only — never host CPU, RAM or real AI telemetry.

No fabricated trend percentages or delta arrows are displayed.

## Date filter semantics (IST)

All date presets and date buckets use `Asia/Kolkata` (`IST`, UTC+05:30):

- Presets: `all`, `today`, `7d` (last 7 IST calendar days inclusive), `30d`, `90d` and `custom`.
- Custom ranges validate `YYYY-MM-DD` calendar dates and reject `fromDate > toDate` in both the filter bar and service layer (`422` `ServiceError('validation')`).
- Timestamp basis per entity:
  - Complaints: `complaint.createdAt`
  - Investigations & agent runs: `investigation.createdAt`
  - Reviews: `review.createdAt`
  - Audit events: `audit.createdAt`
  - Officer accounts, system services and prototype DB summary: **all-time** snapshots (explicitly labeled as unaffected by date filters).
- District and category filters narrow complaints, linked occurrences/indicators/clusters and investigations whose complaint (or cluster complaint set) matches the facet.
- Interactive chart selections (category, district and investigation status bars/segments) apply the corresponding dashboard filter.

## Charts, accessibility and bilingual support

Charts are built with Recharts (`^3.11.3`), already present in `package.json`:

- Theme-aware light and dark palettes observed from `html[data-theme]`.
- Recharts animations disabled when `prefers-reduced-motion: reduce` or the workspace `Reduce motion` preference (`html[data-reduced="true"]`) is active.
- Every chart includes a **Chart / Table** view toggle providing an accessible HTML data table with locale-formatted counts and percentages.
- Accessible `role="img"` labels sit strictly on the chart graphic container so interactive donut legend buttons remain navigable outside `role="img"`.
- Scrollable `.table-wrap` containers use `tabIndex={0}` for keyboard horizontal scrolling.
- Full English and Tamil dictionaries (`src/i18n/locales/en.json`, `src/i18n/locales/ta.json`) cover titles, metrics, filters, chart headings, tooltips, statuses, actions, notices, empty states and errors.

## Data refresh, session isolation and error handling

- `useDashboardData` subscribes to the mock database revision store (`subscribe` / `getRevision`) so mutations and resets update visible metrics automatically without background polling.
- Requests are keyed by `officerId:role` with a cancellation guard so stale async responses cannot overwrite newer filter results and previous-officer data never flashes after switching accounts.
- Manual refresh updates `Last refreshed` only on success; on failure, the previous refresh timestamp is retained and a warning alert is shown.
- Initial load failures (`unavailable`, `internal`, `recovery`, etc.) render `DashboardErrorState` with a retry button and **no** fallback zero counts.
- Empty datasets and empty filtered results render distinct empty states with a **Clear filters** control when filters are active.

## Responsive design

`src/styles/dashboard.css` adapts across `1920px`, `1440px`, `1366px`, `1024px`, `768px` and `390px`:

- Desktop: 4-column metric grids (3-column on Analyst), 2-column chart and panel grids.
- Tablet (`<= 1200px` / `<= 1024px`): 2-column metric grids and single-column chart/panel stacks.
- Mobile (`<= 520px`): single-column metrics and filters, stacked headers and horizontally scrollable tables without page-level overflow, including enlarged Tamil (`115%`).

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:dashboard
npm.cmd run test:auth
npm.cmd run test:mock
npm.cmd run test:shell
npm.cmd run test:showcase
```

`tests/dashboard.mjs` verifies all four role dashboards, exact metric counts, distinct unique indicators vs occurrences, self-review exclusion, IST rollover boundaries, custom date validation, interactive chart filtering, Chart/Table toggles, live database updates, dataset reset empty state, session isolation, simulated failure states, reduced motion, English/Tamil switching, 6 responsive widths with enlarged Tamil, zero backend/external requests and axe-core WCAG 2.1 AA scans.

## Future backend integration and limitations

- The backend snapshot `GET /api/v1/dashboard` accepts only `since` and returns a narrower aggregate DTO. An API adapter will need to map IST date ranges, district/category facets, personal workload counts, indicator/occurrence separation, eligible review filtering and role-gated administrative summaries (see [API_MAPPING.md](API_MAPPING.md)).
- Complaint assignment tracking is not yet modeled in `Complaint`, so `assignedComplaints` renders as unavailable (`—`).
- Intelligence links (`/intelligence/indicators`, `/intelligence/correlation`, `/intelligence/graph`), complaint links and investigation links (`/investigations`, `/investigations/new`, `/investigations/:id`) now resolve to implemented Phase 4.8–4.10 pages; agent monitor, evidence, review and report modules are implemented in Phases 4.11–4.14.
- **Phase 4.15 integration**: Administrator dashboard prototype database links route directly to `/admin/system`, and officer, audit, and simulated service counts reconcile live with [ADMINISTRATION.md](ADMINISTRATION.md), [AUDIT_LOGS.md](AUDIT_LOGS.md), and [SYSTEM_MONITORING.md](SYSTEM_MONITORING.md) via database revision subscriptions.
- Dashboard analytics are browser-local synthetic demonstrations; formal accessibility certification and full-stack verification remain deferred.

## Connected dashboards

API mode uses the shared server aggregate and role-focused shortcuts. See [Connected dashboards](API_DASHBOARD.md) for metric definitions and date scope.
