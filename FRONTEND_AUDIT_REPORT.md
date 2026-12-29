# TN Cyber Intelligence — Frontend UI/UX Audit & Cleanup Report (Step 1)

**Date:** 2026-12-29  
**Branch:** `main` (starting commit: `c8578dc`; frozen backend verified at 100/100 tests, 76/76 OpenAPI ops, schema `v3`)  
**Scope:** Frontend only (`frontend/`). Backend, `README.md`, deployment scripts, `backend/tn_cyber.db`, and `backend/evidence/` remained **100% untouched** (`user_version=1`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).  
**Companion Backend Docs Referenced:** `BACKEND_API_CONTRACT.md`, `FINAL_BACKEND_REPORT.md`, `BACKEND_REQUIREMENT_MATRIX.md`.

---

## 1. Complete Page & Route Inventory (49 Registered Routes)

All 49 routes in `frontend/src/routes/index.tsx` were verified via `api-route-acceptance.mjs` (`245/245` guest + 4-role matrix, `41/41` invalid-ID checks) and live SPA browser audit (`37` operational routes walked against an isolated migrated `v3` SQLite DB).

| Group | Route(s) | Auth / Role | Status in API Mode |
|---|---|---|---|
| Public | `/design-system`, `/connection` | Public | `/design-system` isolated (no longer linked from operational UI); `/connection` live health & capability overview |
| Guest | `/login`, `/session-expired` | Guest | Live officer authentication (memory-only token policy) |
| Overview | `/`, `/dashboard` | Any auth | `ConnectedDashboard` (role-aware KPIs, breakdowns, recent cases) |
| Complaints | `/complaints`, `/complaints/new`, `/complaints/import`, `/complaints/:complaintId`, `/complaints/:complaintId/edit` | Read: all; Create/Import: `admin, investigator` | Live paginated list, intake, CSV/XLSX upload, detail & extraction; `/edit` read-only notice |
| Intelligence | `/intelligence/indicators`, `/intelligence/indicators/:indicatorId`, `/intelligence/correlation`, `/intelligence/correlation/:clusterId`, `/intelligence/graph` | Any auth | Live occurrences, grouped view, shared indicators, dynamic clusters, bipartite graph |
| Investigations | `/investigations`, `/investigations/new`, `/investigations/agents`, `/investigations/:investigationId`, `/investigations/:investigationId/intelligence`, `/investigations/:investigationId/intelligence/{website,domain,payment,context}`, `/investigations/risk`, `/investigations/:investigationId/risk` | Read: all; Start/Cancel: `admin, investigator` | Live 10-agent workflow, polling, cancel, specialist views, complaint risk history |
| Evidence | `/evidence`, `/evidence/integrity`, `/evidence/:evidenceId` | Any auth (upload: `admin, investigator`) | Live manifest, sequential SHA-256 verification, Web Crypto check, exact-byte download |
| Reviews | `/reviews`, `/reviews/history`, `/reviews/:investigationId` | `admin, reviewer` | Live queue, review status list, sequential integrity check & decision submission |
| Reports | `/reports`, `/reports/generate`, `/reports/:reportId` | Any auth | Live JSON/PDF exports + structured report section viewer (no raw JSON `<pre>` blocks) |
| Administration | `/admin/officers`, `/admin/officers/new`, `/admin/permissions`, `/admin/officers/:officerId`, `/admin/officers/:officerId/edit`, `/admin/audit`, `/admin/audit/:eventId`, `/admin/system` | `administrator` | Officer enrollment (directory/edit/reset unsupported by backend), audit log pagination, system & local AI status |
| Workspace | `/settings`, `/help`, `/notifications`, `/access-denied`, `*` | Any auth | Settings & accessibility, searchable Help centre, `/notifications` unavailable notice, 403/404 pages |

---

## 2. Confirmed UI/UX Defects Found & Fixed

| Area | Defect Observed (Real Browser) | Fix Applied |
|---|---|---|
| Utility bar & footer | Always rendered `Hackathon Prototype — Demonstration Environment` and `Version 0.0.0` even in connected API mode. | Gated on `dataSource === 'api'` to display `Authorized Operational Workspace — Local-First` and `Connected Mode · Human verification required for all findings` (`AppHeader.tsx`, `AppShell.tsx`). Mock banner preserved in mock mode. |
| Officer profile header | Rendered `Administrator · audit_admin · audit_admin · Active demo account` (duplicate ID + demo label in API mode). | Deduplicated `officer.id` when equal to `officer.username` and switched label to `Active account` in API mode (`AppHeader.tsx`). |
| Login page | Showed duplicate `Backend Connection Status` buttons on left and right cards; heavy `FastAPI`/`POST /api/v1`/`LocalStorage` jargon. | Removed duplicate button (`LoginPage.tsx`); replaced technical phrasing with officer-friendly copy (`en.json`, `ta.json`). |
| Settings page | `<dl className="adm-kv">` had no loaded CSS on `/settings`, collapsing account details into a raw vertical list; duplicated `audit_admin` 3×; `Demonstration session` heading. | Switched to loaded `<dl className="conn-kv">` grid, deduplicated identical fields, switched heading to `Active session` (`WorkspacePages.tsx`). |
| System Status | Raw `<dl className="card stack">` rendered vertically without grid layout; raw `api`/`healthy`/`connected`/`fallback`/`disabled`; Ollama availability mislabeled `Backend status`. | Converted to `<Card className="shell-panel stack">` + `<dl className="conn-kv">` grid, added `modelStatus` (`Model availability`) and localized status labels in EN & TA (`ConnectedSystem.tsx`). |
| Connectivity table | 4th column (`Target phase`) pushed horizontally out of view at `1366 px`, creating inner scrollbar; alert falsely claimed modules were `pending Phase 5.2+`. | Removed `colPhase` column from `ConnectionStatusPage.tsx` and `ApiWorkspaceLanding.tsx`; corrected alert copy. |
| Dashboard | Repeated bare `audit_admin` below header; unstyled inline date picker; raw enum labels (`telegram_hand...`, `whatsapp_link`, `phishing`, `completed`, `healthy`). | Removed duplicate username, styled date field cleanly, added `humanizeEnumKey()` and localized health status (`ConnectedDashboard.tsx`); widened chart right margin (`CategoryBarChart.tsx`). |
| Investigation / Review / Report | 32-char UID wrapped orphaned trailing `a` onto line 2; Investigation error state still showed 6 broken case action links. | Spanned UID cell across 2 grid columns; hid case action links when investigation failed to load (`ConnectedInvestigationDetailPage.tsx`, `ConnectedReportDetailPage.tsx`, `ConnectedReviewDetailPage.tsx`). |
| Report sections | 7 `<details>` sections rendered raw `<pre>{JSON.stringify(...)}</pre>` blocks; note exposed internal `Nirmala.ttc` filename. | Replaced raw JSON `<pre>` blocks with safe recursive `StructuredDataView` (`<dl className="conn-kv">` / lists); kept `Download JSON` button for raw export (`ConnectedReportDetailPage.tsx`). |
| Outdated factual claim | `apiReviews` claimed `"Self-review is not currently enforced server-side"` / `"Case has no owner column"` (false on v3 backend!). | Updated both `en.json` and `ta.json` to accurately reflect server-enforced independent review; updated `api-reviews.mjs` assertion. |
| Console 404 | `/login` logged `favicon.ico` 404 (`consoleErrors: 1`). | Added inline SVG shield data-URI favicon (`frontend/index.html`) → `consoleErrors: 0`. |
| Graph export tag | Exported JSON labeled `source: 'fastapi-correlation-graph'`. | Renamed to `'tn-cyber-intelligence-correlation-graph'` (`ConnectedRelationshipGraphPage.tsx`). |

---

## 3. Unwanted Elements Removed / Isolated

- Developer/phase strings removed from operational copy across **all 38 routes (`devTermRoutes: 38 → 0`)**: `FastAPI`, `SQLite`, `BLOB`, `LocalStorage`, `sessionStorage`, `HTTP 202`, `HTTP 409`, `POST /api/v1/...`, `GET /api/v1/...`, `PUT/PATCH`, `Phase 5.1`, `Phase 5.2+`, `Phase 5.5`, `Phase {{phase}}`, `review_status: unreviewed`, `Nirmala.ttc`, `approval_integrity_failure`, `Hackathon Prototype`, `Demonstration Prototype`, `Target phase`, `mock-only`.
- `/design-system` link hidden from Help and placeholder pages in API mode (`HelpCentrePage.tsx`, `WorkspacePages.tsx`).
- `/notifications` unsupported link hidden from Help in API mode (`HelpCentrePage.tsx`).
- `/connection` link removed from `ApiFeaturePendingPage.tsx`.
- **Preserved:** Legitimate safety warnings, preliminary AI disclaimers, SHA-256 integrity limitations, and mandatory human verification requirements. Mock-mode test fixtures (`/design-system`, `PrototypeData`, `Phase 4.12` legacy notices asserted by `specialists.mjs`) remain isolated to mock mode only.
- **EN/TA parity verified:** `2,397` English keys, `2,397` Tamil keys (`0` missing in either locale).

---

## 4. Before / After Screenshots (Isolated `v3` Test DB)

Captured via `audit_ui.mjs` against a real isolated migrated `v3` SQLite backend (not stored in git to avoid binary repo bloat):

- **Before:** `C:/Users/vasan/.gemini/antigravity/brain/8827708c-940a-4cca-8791-016f7f101a6f/scratch/audit/before/` (13 PNGs: `login`, `connection`, `dashboard`, `system`, `settings`, `help`, `investigation`, `report`, `reviews`, `audit`, `officers`, `dashboard-ta-dark-1366`, `dashboard-ta-dark-390`)
- **After:** `C:/Users/vasan/.gemini/antigravity/brain/8827708c-940a-4cca-8791-016f7f101a6f/scratch/audit/after/` (matching 13 PNGs)

Key verified visual improvements:
1. `login-en-light-1366.png`: Operational shield header, single connectivity link, clean footer.
2. `connection-en-light-1366.png`: Zero horizontal table clipping at `1366 px`; contradictory Phase 5.2+ alert removed.
3. `dashboard-en-light-1366.png` & `dashboard-ta-dark-1366.png`: Clean profile line, humanized chart labels, Tamil `நலமாக உள்ளது` health status.
4. `system-en-light-1366.png`: Multi-column grid cards replacing raw vertical dump.
5. `settings-en-light-1366.png`: Clean 3-column account grid replacing unstyled `adm-kv` stack.
6. `investigation-en-light-1366.png`, `report-en-light-1366.png`, `reviews-en-light-1366.png`: Single-line UID, corrected independent-review disclosure, structured report sections.

---

## 5. Browser Audit & Button / Navigation Verification

| Metric | Before | After |
|---|---:|---:|
| Operational routes walked (isolated `v3` API mode) | 37 | **37** |
| Horizontal overflow (`390, 768, 1024, 1366, 1920 px` × EN/TA × light/dark) | 0 | **0** |
| Browser console errors | 1 (`favicon.ico` 404) | **0** |
| Uncaught page errors | 0 | **0** |
| Failed HTTP responses (`>= 400`) | 0 | **0** |
| Routes displaying dev/phase/implementation terms | 38 | **0** |
| `axe-core` WCAG 2.1 AA violation pages (EN light & TA dark) | 0 | **0** |
| Dev-only `StrictMode` double-fetch routes | 23 | 23 (dev `StrictMode` aborts first mount; see §7) |
| JS heap snapshot (`used` / `total` MB) | 69.16 / 149.90 MB | 94.21 / 151.03 MB (un-GC'd post-sweep) |
| Avg route settle time (includes `700 ms` deliberate wait) | 767.2 ms | 777.8 ms (~67–78 ms actual render) |

**All 4 roles verified in real browser (allowed & 403-denied routes):**
- `administrator`: Full operational + admin access verified across 37 routes.
- `investigator`: `/dashboard`, `/complaints/new`, `/investigations/{uid}` allowed; `/admin/audit`, `/admin/system`, `/reviews` → `403 — Access Denied`.
- `reviewer`: `/dashboard`, `/reviews`, `/reports/{uid}` allowed; `/complaints/new`, `/admin/officers`, `/admin/audit` → `403 — Access Denied`.
- `analyst`: `/dashboard`, `/intelligence/correlation`, `/reports` allowed; `/complaints/new`, `/reviews`, `/admin/audit` → `403 — Access Denied`.

---

## 6. Backend API Integration Gap Matrix (76 OpenAPI Operations vs Frontend)

Compared `BACKEND_API_CONTRACT.md` (76 ops, schema `v3`) against `frontend/src/services/http/`:

### Already Integrated (31 ops — v1 baseline)
- System & Auth (5): `GET /`, `GET /health`, `POST /auth/login`, `POST /auth/officers`, `POST /auth/logout`
- Complaints, Uploads & Indicators (6): `POST/GET /complaints/`, `GET /complaints/{id}`, `POST /uploads/complaints`, `POST /indicators/extract/{id}`, `GET /indicators/`
- Correlation (4): `POST /correlation/extract-pending`, `GET /correlation/{shared-indicators,clusters,graph}`
- Investigations, Risk, Evidence, Reports, Review, Audit & Dashboard (16): `POST /investigations`, `GET /investigations/{uid}`, `/agents`, `/results`, `POST /cancel`, `GET /complaints/{cid}/risk-history`, `GET/POST /investigations/{uid}/evidence`, `GET /evidence/{eid}/{verify,download}`, `GET /investigations/{uid}/report(.pdf)`, `POST /investigations/{uid}/review`, `GET /audit`, `GET /dashboard`, `GET /dashboard/investigations`

### Standalone Backend Ops Not Wired Directly (6 ops — handled inside workflow today)
- `POST /api/v1/analysis/{website,domain,infrastructure,payment}` (4 ops)
- `GET /api/v1/llm/health`, `POST /api/v1/llm/analyze` (2 ops)

### Existing Frontend Integrations Requiring `v3` Updates
1. **`dto/complaints.ts` & complaint detail:** Render optional `source_metadata` for NCRP imports.
2. **`dto/indicators.ts` & badges:** Add 5 expanded types (`instagram_handle`, `facebook_profile`, `telegram_handle`, `whatsapp_link`, `payment_link`).
3. **`dto/specialists.ts` & payment/investigation views:** Render `payment_methods`, `gateway_domains`, `beneficiaries`, `observed_evidence`, `suspected_findings`, plus `payment_risk`, `website_intel_ids`, and `classification_ids` from `/investigations/{uid}/results`.
4. **`ConnectedReviewDetailPage.tsx`:** Handle `403 "Independent reviewer required"` explicitly with dedicated self-review error copy (currently falls back to generic forbidden text).
5. **`tests/api-administration-live.mjs:94`:** Hardcodes OpenAPI count `=== 37` (must update to `76` in integration step).

### New Backend APIs Requiring Frontend Integration (39 ops — Step 2 Plan Only)
- **Step 2 Intelligence & Collection (13 ops, new UI pages needed):**
  - `/intelligence/blacklist` (`POST /import`, `GET /`, `GET /lookup`) — Blacklist Management & Lookup page
  - `/intelligence/indicators/status` (`PUT`, `GET`) — 7-status persistent triage controls on Indicator pages
  - `/intelligence/correlation/lookalikes` (`POST`) — Look-alike domain leads tab
  - `/intelligence/infrastructure/{correlate,relations}` (`POST`, `GET`) — Infrastructure relationship table
  - `/collection/{website,domain}`, `/collection/jobs{,/{job_id},/{job_id}/cancel}` (5 ops) — Controlled collection & job monitor
- **Step 3 Processing, Verification, Records, Notices & Monitoring (26 ops, new UI pages needed):**
  - `/processing/scoring-configs` (`POST`, `GET`) — Admin scoring rules & versioning UI
  - `/processing/taxonomy` (`GET`, `POST`) — Fraud category registry UI
  - `/processing/classifications{,/{cid},/{cid}/verify}` (`POST`, `GET`, `GET`, `POST`) — Classification & per-flag independent human verification page
  - `/processing/website-intel{,/export,/{wid}}` (`POST`, `GET`, `GET`, `GET`) — Consolidated website intelligence table + CSV/XLSX/JSON exports
  - `/processing/notice-templates` (`POST`, `GET`), `/processing/notices{/draft,,/{nid}/docx,/{nid}/pdf}` (6 ops) — Draft Section 79(3)(b) notice workflow (verified-only)
  - `/monitoring/targets{,/{tid},/{tid}/run,/{tid}/cancel,/{tid}/snapshots}`, `/monitoring/alerts{,/export}` (8 ops) — Periodic monitoring targets, change snapshots, alerts & CSV/XLSX exports

### Unsupported Existing UI Features (Backend v3)
- Officer directory, profile editing, activation, password reset, role updates (`/admin/officers/:id`).
- Complaint editing (`PUT/PATCH`).
- Server-side audit filtering / single-event fetch by ID (`/admin/audit/:id`).
- Operational notification feed (`/notifications`).

---

## 7. Performance & Build Results

- **Lint:** `eslint .` — **0 errors, 0 warnings**.
- **Typecheck & Production Build:** `tsc --noEmit && vite build` — **PASS in `4.06 s`** (`3,318` modules transformed).
- **Notable chunks (after cleanup):**
  - `index-D8xwz3N9.js`: `498.88 kB` (gzip `108.51 kB`) — contains static EN+TA locales
  - `vendor-charts-C5nubdpW.js`: `507.04 kB` (gzip `142.06 kB`) — Recharts (>500 kB Vite advisory)
  - `vendor-react-DeMzaX57.js`: `310.80 kB` (gzip `98.03 kB`)
  - `services-ClEZwglE.js`: `212.93 kB` (gzip `58.81 kB`)
  - `vendor-flow-CFVfIdJM.js`: `191.39 kB` (gzip `66.43 kB`)
  - Lazy feature chunks: `0.38 kB – 64.21 kB` (all route lazy loading preserved).
- **Vite advisories (pre-existing):** `NotificationPanel.tsx` and `WorkspacePages.tsx` trigger `INEFFECTIVE_DYNAMIC_IMPORT` warnings because they are imported both statically and dynamically.
- **Duplicate API requests:** In Vite dev mode, React `StrictMode` intentionally double-invokes effects; `useApiQuery` aborts the first request cleanly before state updates. Production builds do not double-mount.

---

## 8. Automated & Browser Test Results

| Check | Result |
|---|---|
| `npm run lint` | **PASS** (0 errors) |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS** (`4.06 s`) |
| `node tests/api-auth.mjs` | **PASS** (`0` axe violations on EN light, workspace, TA dark 115%) |
| `node tests/api-route-acceptance.mjs` | **PASS** (`245/245` role matrix, `41/41` invalid IDs) |
| `audit_ui.mjs after` (isolated `v3` DB, 37 routes, 4 roles, EN/TA, light/dark, 390–1920 px) | **PASS** (`0` overflow, `0` console errors, `0` page errors, `0` bad responses, `0` dev-term routes, `0` axe violations) |
| `node tests/api-reviews.mjs` / `node tests/api-reports.mjs` | **Not run cleanly in sandbox** (hardcoded ports `5183` busy / `5184` `EACCES` on loopback bind) |
| Full `verify:frontend` mock suite | **Not re-run in this pass** (mock-mode copy/selectors preserved untouched) |

---

## 9. Remaining Minor Issues (Non-Blocking for Step 2)

1. At `390 px` Tamil dark mode, the 7-bar `Indicators by type` chart still slightly clips the rightmost bar label inside Recharts SVG width (switching to horizontal layout below `600 px` will fully resolve it).
2. `admin.settings.readOnlyAccountNote` (`"in this prototype"`) and `help.description` / `help.topics.limitations.title` still reference `"prototype"` in shared mock/API keys.
3. `/connection` remains a public diagnostic page showing raw backend endpoint paths (`GET /api/v1/...`); consider gating behind `administrator` role in Step 2.
4. `ConnectedInvestigationDetailPage` reports `evidenceCount` from the results snapshot (`5`) while Report/Review report live manifest count (`6`).
5. Desktop sidebar at `1366 × 900` clips `"Audit Logs"` mid-line inside sticky `overflow: auto` without a scroll-fade cue.
6. Legacy `api-reviews.mjs` and `api-reports.mjs` hardcode ports `5183`/`5184` instead of ephemeral port `0`; `api-administration-live.mjs` hardcodes `37` OpenAPI ops.
7. Bundle optimization opportunity: lazy-load `en.json`/`ta.json` and isolate Recharts/static imports (`NotificationPanel`, `WorkspacePages`) in a later pass.

---

## 10. Individual Commit Log (One File = One Commit)

| Commit | File | Summary |
|---|---|---|
| `ae1e5a2` | `frontend/index.html` | Inline SVG favicon eliminating 404 console error |
| `c2da140` | `frontend/src/components/layout/AppHeader.tsx` | Operational utility bar & deduplicated officer ID in API mode |
| `1537010` | `frontend/src/components/layout/AppShell.tsx` | Operational footer replacing prototype version in API mode |
| `90a3dbf` | `frontend/src/features/auth/LoginPage.tsx` | Removed duplicate connectivity link on login page |
| `1c42721` | `frontend/src/pages/WorkspacePages.tsx` | Hidden `/design-system` link in API mode & fixed Settings account grid |
| `c967da1` | `frontend/src/features/help/HelpCentrePage.tsx` | Operational disclaimer & hidden dev/pending links in API mode |
| `3db53a7` | `frontend/src/features/admin/system/ConnectedSystem.tsx` | Grid cards, `modelStatus` label & localized status values |
| `3ea5f4a` | `frontend/src/features/dashboard/ConnectedDashboard.tsx` | Humanized enum labels & clean header/filter layout |
| `1a21571` | `frontend/src/features/dashboard/charts/CategoryBarChart.tsx` | Increased bar chart margin to reduce narrow-screen label clipping |
| `4a74b07` | `frontend/src/features/connection/ConnectionStatusPage.tsx` | Removed phase column causing horizontal clipping at `1366 px` |
| `c9028b9` | `frontend/src/features/connection/ApiWorkspaceLanding.tsx` | Removed target phase column from workspace capability table |
| `d215e48` | `frontend/src/features/connection/ApiFeaturePendingPage.tsx` | Replaced phase target wording with clean unavailable notice |
| `1d22dcc` | `frontend/src/features/intelligence/connected/ConnectedRelationshipGraphPage.tsx` | Renamed graph export source identifier |
| `2498fd8` | `frontend/src/features/investigations/connected/ConnectedInvestigationDetailPage.tsx` | Hidden case action links on error & spanned UID cleanly |
| `3f9ffb8` | `frontend/src/features/reports/connected/ConnectedReportDetailPage.tsx` | Rendered structured report sections without raw JSON `<pre>` blocks |
| `8419baa` | `frontend/src/features/reviews/connected/ConnectedReviewDetailPage.tsx` | Spanned investigation UID across two grid columns |
| `d62d95f` | `frontend/src/i18n/locales/en.json` | Removed dev jargon & outdated self-review claim |
| `949bdcb` | `frontend/src/i18n/locales/ta.json` | Removed dev jargon & preserved exact EN/TA key parity (`2,397`) |
| `142e0f8` | `frontend/tests/api-auth.mjs` | Aligned assertions with cleaned operational copy |
| `af3eced` | `frontend/tests/api-reviews.mjs` | Updated assertion to match server-enforced self-review |
| `e056ec3` | `frontend/tests/api-route-acceptance.mjs` | Aligned route markers with cleaned operational copy |
| *(this commit)* | `FRONTEND_AUDIT_REPORT.md` | Final Frontend Step 1 audit report |

---

**Step 1 complete. Ready to stop pending approval for Frontend Step 2 (integrating the 39 new v3 backend operations & updating the 5 existing DTO/UI views).**
