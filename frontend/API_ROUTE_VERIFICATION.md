# Phase 5.8 API Route Verification Ledger

This ledger closes **P58-07** (exhaustive route-by-role verification) and **P58-08** (invalid identifier and query-parameter verification) for the **49** registered route entries in [`src/routes/index.tsx`](src/routes/index.tsx) (2 public, 2 guest-only, 1 index redirect, 19 module routes from [`src/config/navigation.ts`](src/config/navigation.ts), and 25 additional explicit routes including 17 parameterized routes).

See [API_VERIFICATION_LEDGER.md](API_VERIFICATION_LEDGER.md) for the complete 37-operation backend endpoint ledger (not duplicated here).

> **Verification scope distinction:** [`tests/api-route-acceptance.mjs`](tests/api-route-acceptance.mjs) executes exhaustive navigation, authorization-guard, refresh, and invalid-identifier checks in API mode against controlled actual-contract HTTP fixtures via Vite. Real isolated FastAPI authorization (401/403/409/422), upload persistence, audit logging, and browser-through-Vite-proxy verification are covered separately in [`tests/api-administration-live.mjs`](tests/api-administration-live.mjs).

## 1. Summary

| Metric | Value |
| --- | --- |
| Registered route entries | **49** (`/` index redirect + 48 named/wildcard patterns) |
| Parameterized routes | **17** |
| Session categories | **5** (`unauthenticated`, `administrator`, `investigator`, `reviewer`, `analyst`) |
| Route-by-role combinations tested | **245** (49 × 5) |
| Passed / Failed / Excluded | **245 / 0 / 0** |
| Invalid identifier, query-param, & stale-state scenarios | **41** (**41 passed**, **0 failed**) |
| Uncaught JavaScript `pageerror` count | **0** |
| Confirmed defects found & fixed | **1** (`fba9af2` — `ConnectedEvidenceDetailPage.tsx`) |
| Mock DB initialized / bearer token in web storage | **No** (`tnci.mock.database === null`, zero token strings in storage) |

## 2. Complete Route-by-Role Matrix (P58-07)

Role permission groups match [`src/services/mock/permissions.ts`](src/services/mock/permissions.ts):
- **read**: `administrator`, `investigator`, `reviewer`, `analyst`
- **investigate**: `administrator`, `investigator`
- **review**: `administrator`, `reviewer`
- **administer**: `administrator`

Legend for actual outcomes recorded by `test:api-route-acceptance`:
- `public`: rendered public page directly
- `guest`: rendered guest page (`/login`, `/session-expired`)
- `→login`: redirected unauthenticated request to `/login`
- `→dash`: redirected authenticated guest-route request to `/dashboard`
- `→dash (ok)`: index redirect `/` to authorized `/dashboard`
- `ok`: authorized connected or shared page rendered expected heading and fixture marker
- `denied`: rendered `Access denied` heading despite direct URL entry
- `cap-gate`: rendered `ApiFeaturePendingPage` capability gate
- `404`: rendered `Page not found` heading

| # | Route Pattern | Auth | Permission | Capability | Mock | API | Unauth | Admin | Inv | Rev | Analyst | Test Ref |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `/design-system` | Public | None | Shared | Yes | Yes | `public` | `public` | `public` | `public` | `public` | `api-route-acceptance` |
| 2 | `/connection` | Public | None | `health` | Yes | Yes | `public` | `public` | `public` | `public` | `public` | `api-route-acceptance` |
| 3 | `/login` | Guest | None | `authentication` | Yes | Yes | `guest` | `→dash` | `→dash` | `→dash` | `→dash` | `api-route-acceptance`, `api-administration-live` |
| 4 | `/session-expired` | Guest | None | `authentication` | Yes | Yes | `guest` | `→dash` | `→dash` | `→dash` | `→dash` | `api-route-acceptance` |
| 5 | `/` | Auth | `read` | `dashboard` | Yes | Yes | `→login` | `→dash (ok)` | `→dash (ok)` | `→dash (ok)` | `→dash (ok)` | `api-route-acceptance` |
| 6 | `/dashboard` | Auth | `read` | `dashboard` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance`, `api-administration-live` |
| 7 | `/complaints` | Auth | `read` | `complaints` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 8 | `/complaints/new` | Auth | `investigate` | `complaints` | Yes | Yes | `→login` | `ok` | `ok` | `denied` | `denied` | `api-route-acceptance` |
| 9 | `/complaints/import` | Auth | `investigate` | `bulkImport` | Yes | Yes | `→login` | `ok` | `ok` | `denied` | `denied` | `api-route-acceptance` |
| 10 | `/intelligence/indicators` | Auth | `read` | `indicators` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 11 | `/intelligence/correlation` | Auth | `read` | `correlation` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 12 | `/intelligence/graph` | Auth | `read` | `correlation` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 13 | `/investigations` | Auth | `read` | `investigations` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 14 | `/investigations/new` | Auth | `investigate` | `investigations` | Yes | Yes | `→login` | `ok` | `ok` | `denied` | `denied` | `api-route-acceptance` |
| 15 | `/investigations/agents` | Auth | `read` | `agents` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 16 | `/investigations/risk` | Auth | `read` | `risk` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 17 | `/evidence` | Auth | `read` | `evidence` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance`, `api-administration-live` |
| 18 | `/reviews` | Auth | `review` | `reviews` | Yes | Yes | `→login` | `ok` | `denied` | `ok` | `denied` | `api-route-acceptance` |
| 19 | `/reports` | Auth | `read` | `reports` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 20 | `/admin/officers` | Auth | `administer` | `officers` | Yes | Partial | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance`, `api-administration-live` |
| 21 | `/admin/audit` | Auth | `administer` | `audit` | Yes | Partial | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance`, `api-administration-live` |
| 22 | `/admin/system` | Auth | `administer` | `systemStatus` | Yes | Partial | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance`, `api-administration-live` |
| 23 | `/settings` | Auth | `read` | Shared | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 24 | `/help` | Auth | `read` | Shared | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 25 | `/complaints/:complaintId` | Auth | `read` | `complaints` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 26 | `/complaints/:complaintId/edit` | Auth | `investigate` | `complaints` (blocked) | Yes | Notice | `→login` | `ok` | `ok` | `denied` | `denied` | `api-route-acceptance` |
| 27 | `/intelligence/indicators/:indicatorId` | Auth | `read` | `indicators` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 28 | `/intelligence/correlation/:clusterId` | Auth | `read` | `correlation` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 29 | `/investigations/:investigationId` | Auth | `read` | `investigations` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 30 | `/investigations/:investigationId/intelligence` | Auth | `read` | `specialists` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 31 | `/investigations/:investigationId/intelligence/website` | Auth | `read` | `specialists` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 32 | `/investigations/:investigationId/intelligence/domain` | Auth | `read` | `specialists` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 33 | `/investigations/:investigationId/intelligence/payment` | Auth | `read` | `specialists` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 34 | `/investigations/:investigationId/intelligence/context` | Auth | `read` | `specialists` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 35 | `/investigations/:investigationId/risk` | Auth | `read` | `risk` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 36 | `/evidence/integrity` | Auth | `read` | `evidence` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 37 | `/evidence/:evidenceId` | Auth | `read` | `evidence` | Yes | Yes | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance`, `api-administration-live` |
| 38 | `/reviews/history` | Auth | `review` | `reviews` | Yes | Partial | `→login` | `ok` | `denied` | `ok` | `denied` | `api-route-acceptance` |
| 39 | `/reviews/:investigationId` | Auth | `review` | `reviews` | Yes | Partial | `→login` | `ok` | `denied` | `ok` | `denied` | `api-route-acceptance` |
| 40 | `/reports/generate` | Auth | `read` | `reports` | Yes | Partial | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 41 | `/reports/:reportId` | Auth | `read` | `reports` | Yes | Partial | `→login` | `ok` | `ok` | `ok` | `ok` | `api-route-acceptance` |
| 42 | `/admin/officers/new` | Auth | `administer` | `officers` | Yes | Yes | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance`, `api-administration-live` |
| 43 | `/admin/permissions` | Auth | `administer` | `officers` | Yes | Static | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance` |
| 44 | `/admin/officers/:officerId/edit` | Auth | `administer` | `officerManagement` (unavailable) | Yes | Limits | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance` |
| 45 | `/admin/officers/:officerId` | Auth | `administer` | `officerManagement` (unavailable) | Yes | Limits | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance` |
| 46 | `/admin/audit/:eventId` | Auth | `administer` | `auditDetailExport` (session-only) | Yes | Session | `→login` | `ok` | `denied` | `denied` | `denied` | `api-route-acceptance`, `api-administration-live` |
| 47 | `/notifications` | Auth | Shell only | `notifications` (`unsupported-by-backend`) | Yes | Gate | `→login` | `cap-gate` | `cap-gate` | `cap-gate` | `cap-gate` | `api-route-acceptance`, `api-auth` |
| 48 | `/access-denied` | Auth | Shell only | Shared | Yes | Yes | `→login` | `denied` | `denied` | `denied` | `denied` | `api-route-acceptance` |
| 49 | `*` (unknown) | Auth | Shell only | Shared | Yes | Yes | `→login` | `404` | `404` | `404` | `404` | `api-route-acceptance`, `api-administration-live` |

> **Capability-gated & unsupported API-mode routes:** `/notifications` renders `ApiFeaturePendingPage` directly in API mode (note: `CapabilityGate` wraps module/explicit routes whose entries in `API_CAPABILITIES` are all `integrated`; `notifications`, `officerManagement`, and `auditDetailExport` are explicitly surfaced via dedicated API-mode views). `/complaints/:complaintId/edit` renders `ConnectedComplaintEditBlockedPage` because FastAPI has no `PUT/PATCH` complaint endpoint. `/admin/officers/:officerId` and `/admin/officers/:officerId/edit` render `ConnectedOfficerLanding` disclosing officer-lifecycle limits. `/admin/audit/:eventId` displays only an event opened from the current session's audit list.

## 3. Direct URL Entry, Refresh & Session Restoration

- **Unauthenticated direct URL entry**: All 49 routes were loaded directly via `page.goto()`. Public routes (`/design-system`, `/connection`) and guest routes (`/login`, `/session-expired`) rendered without redirect. All 45 authenticated routes (including `/`, `/notifications`, `/access-denied`, and `*`) redirected to `/login`.
- **Authenticated guest-route redirects**: Signed-in navigation to `/login` and `/session-expired` redirected to `/dashboard` for all four roles.
- **Full browser refresh (memory-only auth)**: For each of the 4 authenticated roles, loading `/complaints/1` and triggering `page.reload()` cleared the memory-only bearer session and redirected to `/login` with zero mock DB initialization and zero token strings in `localStorage` or `sessionStorage`.
- **Mid-session expiry (401)**: A fixture HTTP 401 on an authenticated read redirected the browser to `/session-expired`.

## 4. Invalid Identifier & Query-Parameter Matrix (P58-08)

All **41** scenarios passed in `test:api-route-acceptance` with zero uncaught JS errors, no infinite loading, no stale previous resource text in `<main>`, no mock fallback, and verified recovery links:

| Area | Route(s) Tested | Invalid States Verified | Result |
| --- | --- | --- | --- |
| Complaints | `/complaints/:complaintId`, `/complaints/:complaintId/edit` | Malformed (`abc`, `-1`, `1.5`), nonexistent (`999999`), client switch valid → invalid/nonexistent; edit blocked page for malformed (`abc`) and nonexistent (`999999`) | 6/6 PASS |
| Indicators | `/intelligence/indicators/:indicatorId` | Malformed base64 (`not-base64!!!`), valid base64 wrong JSON shape, well-formed nonexistent key; client switch valid → malformed/nonexistent | 3/3 PASS |
| Correlation clusters | `/intelligence/correlation/:clusterId` | Nonexistent (`CLUSTER-MISSING-999`), malformed (`bad%20cluster!`), client switch valid → nonexistent | 2/2 PASS |
| Investigations | `/investigations/:investigationId`, `/investigations/new` | Malformed (`bad!uid`), nonexistent UUID, client switch valid → malformed/nonexistent; `?complaintId=invalid` | 3/3 PASS |
| Agent monitoring | `/investigations/agents` | Nonexistent `?id=<missing-uuid>`, malformed `?id=bad!uid`, client switch valid (`12 ms`) → nonexistent | 2/2 PASS |
| Specialist intelligence | `/investigations/:investigationId/intelligence` and `/website`, `/domain`, `/payment`, `/context` | Nonexistent UUID across overview and all 4 child routes with client switch from valid (`1 recorded item(s)` / specialist markers) → nonexistent | 5/5 PASS |
| Risk assessment | `/investigations/:investigationId/risk` | Nonexistent UUID, malformed (`bad!uid`), client switch valid (`42 / 100`) → nonexistent | 2/2 PASS |
| Evidence & integrity | `/evidence`, `/evidence/integrity`, `/evidence/:evidenceId` | Nonexistent `?caseId=<missing-uuid>` on list & integrity; missing `caseId` on detail; invalid `caseId` association on detail; malformed evidence ID; client switch from verified valid artifact → nonexistent artifact (verifies no stale verification banner) | 6/6 PASS |
| Officer review | `/reviews/:investigationId` | Nonexistent UUID, malformed (`bad!uid`), client switch valid → nonexistent | 2/2 PASS |
| Reports | `/reports/:reportId` | Nonexistent UUID, malformed (`bad!uid`), incomplete investigation returning HTTP `409`, client switch valid → nonexistent/conflict | 3/3 PASS |
| Officer administration | `/admin/officers/:officerId`, `/admin/officers/:officerId/edit` | Nonexistent (`OFF-999999`) and malformed (`bad!id`) render explicit officer-limits landing with link to `/admin/officers/new` | 2/2 PASS |
| Audit details | `/admin/audit/:eventId` | Direct URL valid ID (`42`), malformed (`abc`), nonexistent (`999999`) show session-only scope notice and link back to `/admin/audit` | 3/3 PASS |
| Capability gate & unknown | `/notifications`, `/complaints/1/nonexistent/deep` | Explicit API-mode pending gate with `/dashboard` link; deep unknown path renders `Page not found` | 2/2 PASS |

## 5. Confirmed Defect & Fix

| Commit | File | Root Cause | Minimal Fix |
| --- | --- | --- | --- |
| `fba9af2` | [`src/features/artifacts/connected/ConnectedEvidenceDetailPage.tsx`](src/features/artifacts/connected/ConnectedEvidenceDetailPage.tsx) | `verifyResult`, `browserSha`, `actionError`, `copied`, `verifying`, and `downloading` state were not scoped to the current artifact. Navigating client-side from a verified artifact to a different or nonexistent `evidenceId` left the previous artifact's `"Backend verification passed"` banner visible. | Scoped all six states to `officerId + caseId + evidenceId` with a `useRef`/`useEffect` guard against stale async completions. |

## 6. Executed Commands & Results

- `npm run lint` (standalone & inside aggregate): **PASS** (exit code `0`)
- `npm run build` (standalone & inside aggregate): **PASS** (exit code `0`, `dist/assets/index-_LYr2V9w.js` **1,773.66 kB** / **471.40 kB** gzip)
- `npm run test:api-evidence` (targeted & inside aggregate): **PASS** (exit code `0`, 2 axe scans, 0 violations)
- `npm run test:api-route-acceptance` (targeted & inside aggregate): **PASS** (exit code `0`, **245/245** route-by-role, **41/41** invalid-ID/query/stale-state, 0 page errors)
- `npm run verify:frontend` (full sequential aggregate): **PASS** — **47/47 passed** (exit code `0`, **29m8s**), including `test:api-administration-live` (**88.4s**, 12 upload axe scans, real isolated FastAPI + SQLite + Vite proxy) and `test:api-route-acceptance` (**210.7s**).

## 7. Remaining Limitations

- Exhaustive route-matrix and invalid-identifier coverage in `api-route-acceptance.mjs` uses controlled actual-contract HTTP fixtures; real FastAPI testing for every single endpoint remains part of Phase 6 comprehensive runtime verification.
- Real backend enforcement limits (no officer lifecycle CRUD, no server audit detail/export or tamper-evident log, no complaint edit endpoint, no immutable report snapshots, no notifications service, no host telemetry, no live Ollama verification) remain documented in [API_MAPPING.md](API_MAPPING.md) and [INTEGRATION_ACCEPTANCE.md](INTEGRATION_ACCEPTANCE.md).
- Production readiness is **not** claimed; Phase 6 runtime testing and Phase 7 hardening remain ahead.
