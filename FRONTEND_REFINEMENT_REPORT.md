# TN Cyber Intelligence — Final Frontend UI/UX Refinement & Performance Report (Step 3)

**Date:** 2026-12-29  
**Branch:** `main` (Step 2 end commit: `a1f453c`; frozen backend: schema `v3`, 76 OpenAPI ops, 100/100 tests)  
**Scope:** Frontend only (`frontend/`). Zero edits to `backend/`, `README.md`, deployment scripts, `backend/tn_cyber.db`, or `backend/evidence/` (`user_version=1`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).

---

## 1. UI/UX Refinements Applied

| Commit | File | Improvement |
|---|---|---|
| `4e6eacc` | `frontend/src/features/dashboard/charts/CategoryBarChart.tsx` | Automatically switches bar charts to `layout="vertical"` on viewports `<= 560 px` when `data.length > 4` (eliminates `390 px` Tamil/English label clipping), and adds explicit React `key` props on `ResponsiveContainer` and `BarChart` to fix Recharts SVG staircase corruption when resizing dynamically from `390 px` back to `1366 px`. |
| `01fc4a6` | `frontend/src/styles/components.css` | Scoped `[role='tablist']` underline border to `:not(.row)` so button-style tab groups (Intelligence Repository, Website Intelligence, Monitoring) render cleanly without a stray divider line underneath. |
| `0112b1c` | `frontend/src/styles/shell.css` | Tightened desktop sidebar navigation padding/height (`0.38rem 0.55rem`, `min-height: 2.05rem`) so `Case Management` (including `Draft Legal Notices` and `Monitoring & Alerts`) fits cleanly at `1366 × 900`. |
| `e3555fc` | `frontend/src/routes/index.tsx` | Replaced ineffective `lazy()` imports for `NotificationPanel` and `WorkspacePages` (already statically imported by `AppShell.tsx` and `AuthGuards.tsx`) with direct static imports, eliminating **both** Vite `INEFFECTIVE_DYNAMIC_IMPORT` warnings. |
| `bad01a8` | `frontend/src/features/help/HelpCentrePage.tsx` | Switched the Help `Limitations` topic in API mode to operational scope copy (`operationalLimitationsTitle` / `operationalLimitationsBody`) so opening the accordion never exposes `LocalStorage`/`FastAPI`/`SQLite` mock-mode text. |
| `db546ee` | `frontend/src/i18n/locales/en.json` | Polished remaining `"prototype"` wording in `admin.settings.readOnlyAccountNote` and `help.description`, added operational Limitations keys, and fixed indentation. |
| `25be37f` | `frontend/src/i18n/locales/ta.json` | Matching Tamil polish with exact key parity (`2,617` EN / `2,617` TA, `0` missing). |

---

## 2. Production Performance & Bundle Measurements

Measured against the actual built production bundle (`vite build` + `vite preview`, `VITE_DATA_MODE=api`, isolated migrated `v3` DB, NO dev `StrictMode` double-mount):

| Metric | Dev Audit Baseline (Step 1) | Production Bundle (Step 3) |
|---|---:|---:|
| Initial page load (`/login` → `<h1>`) | — | **`1,919 ms`** (prior cold run: `1,152 ms`) |
| Routes tested | 37 | **24** (all core + all 6 new Step 2 workspaces) |
| Avg route render time (excluding settle wait) | ~67–78 ms | **`89.3 ms`** |
| Duplicate API request routes | 23 (`StrictMode` dev only) | **`0`** (exact 1× request per resource) |
| Horizontal overflow (`390, 768, 1024, 1366, 1920 px`) | 0 | **`0`** |
| `axe-core` WCAG 2.1 AA violation pages | 0 | **`0`** (all 24 EN light + 7 TA dark pages) |
| Browser console errors | 1 (`favicon.ico` 404) | **`0`** |
| Uncaught page errors | 0 | **`0`** |
| Bad HTTP responses (`>= 400`) | 0 | **`0`** |
| JS heap snapshot (`used` / `total`) | 94.21 / 151.03 MB (dev) | **`53.41 / 112.78 MB`** (prod) |
| Vite `INEFFECTIVE_DYNAMIC_IMPORT` warnings | 2 | **`0`** |

**Production build (`tsc --noEmit && vite build`, `4.04 s`, `3,327` modules):**
- `index-BDOs0NbY.js`: `539.19 kB` (gzip `116.88 kB`) — static EN+TA locales
- `vendor-charts-C5nubdpW.js`: `507.04 kB` (gzip `142.06 kB`) — Recharts (advisory >500 kB)
- `vendor-react-DeMzaX57.js`: `310.80 kB` (gzip `98.03 kB`)
- `services-CmamxutD.js`: `221.17 kB` (gzip `60.56 kB`)
- `vendor-flow-CFVfIdJM.js`: `191.39 kB` (gzip `66.43 kB`)
- Lazy feature chunks: `0.38 kB – 64.22 kB` (all 6 Step 2 workspaces `6.75 kB – 19.91 kB`: `ConnectedNoticesPage` `6.75 kB`, `ConnectedRiskConfigPage` `8.28 kB`, `ConnectedMonitoringPage` `9.84 kB`, `ConnectedClassificationsPage` `10.58 kB`, `ConnectedWebsiteIntelPage` `16.90 kB`, `ConnectedIntelligenceRepositoryPage` `19.91 kB`).

---

## 3. Page-by-Page & Responsive Verification

- **All 24 production operational routes** verified at **`390, 768, 1024, 1366, and 1920 px`** with **`0` horizontal overflows** and **`0` WCAG 2.1 AA `axe-core` violations**.
- **6 New Workspaces visually & functionally verified:** Intelligence Repository, Website Intelligence (Website Risk / Payment Risk / AI Confidence visually distinct + disabled collection state), Classification Review (AI recommendation vs verified decision + self-review `403`), Draft Legal Notices (legal draft banner + DOCX/PDF), Monitoring & Alerts (disabled state + CSV/XLSX), and Risk Configuration (versioned scoring + 21-category taxonomy).
- **Evidence count consistency:** Verified live in Step 2 E2E (`liveEvidenceCount: 7` on Investigation Details matches Evidence Repository & Report).
- **Notice-template administration (`POST /api/v1/processing/notice-templates`):** Explicitly documented as intentionally unavailable in the operational UI until formal legal-approval governance exists (service method `apiProcessing.createNoticeTemplate` remains typed and ready).

---

## 4. Before / After Visual Verification

Screenshots saved under `C:/Users/vasan/.gemini/antigravity/brain/8827708c-940a-4cca-8791-016f7f101a6f/scratch/step3/`:
- `dashboard-ta-dark-390.png`: Horizontal bar charts cleanly display all 9 indicator types (`Domain`, `Email`, `Instagram Handle`, `Messaging Link`, `Phone`, `Telegram Handle`, `UPI`, `URL`, `WhatsApp Link`) with **zero clipping**.
- `dashboard-ta-dark-1366.png`: Confirmed crisp vertical bars after resizing dynamically from `390 px → 1366 px` (diagonal bar staircase bug resolved by explicit React `key` remounting).
- `dashboard-en-light-1366.png` & `help-en-light-1366.png`: Tighter sidebar exposes all `Case Management` items including `Draft Legal Notices` and `Monitoring & Alerts`; Help displays `System scope and limitations`.

---

## 5. Automated & Regression Suite Results

| Suite | Result |
|---|---|
| EN/TA translation key parity | **PASS** (`2,617` EN / `2,617` TA, `0` missing) |
| `npm run lint` (`eslint .`) | **PASS** (`0` errors, `0` warnings) |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS** (`4.04 s`, `0` `INEFFECTIVE_DYNAMIC_IMPORT` warnings) |
| `audit_step3_prod.mjs` (prod `vite preview`, 24 routes, 5 widths, EN/TA, light/dark, `axe-core`) | **PASS** (`0` duplicates, `0` overflow, `0` axe, `0` console/page/HTTP errors) |
| `node tests/api-auth.mjs` | **PASS** (`0` axe violations across EN light, workspace, TA dark 115%) |
| `node tests/api-reviews.mjs` | **PASS** (`4/4` axe checks = `0`) |
| `node tests/api-reports.mjs` | **PASS** (`4/4` axe checks = `0`) |
| `node tests/api-route-acceptance.mjs` | **245/245 role matrix PASS; 40/41 invalid IDs PASS** (see honest note below) |
| Full mock `verify:frontend` | **Not re-run in this pass** (mock-mode data/tests left untouched) |

---

## 6. Remaining Limitations (Documented Honestly)

1. **Frozen backend race condition (`backend/app/services/notices.py`):** `ensure_default_templates(db)` raised `IntegrityError: UNIQUE constraint failed: notice_templates.code` when two concurrent `GET /api/v1/processing/notice-templates` requests hit an empty DB. Frontend in-flight deduplication in `v3Services.ts` avoids firing duplicate requests from the same client session, **but does not fix the server-side race for multiple concurrent clients/tabs** — backend fix (`INSERT OR IGNORE` / `IntegrityError` handling) is required post-freeze.
2. **`api-route-acceptance.mjs` 1/41 invalid scenario:** `evidence detail stale verify banner after client switch` fired `page.getByText(/verification passed/i).count()` synchronously right after `spaNavigate` before React finished committing the route transition. `ConnectedEvidenceDetailPage.tsx` already strictly isolates `verifyState`, `browserShaState`, and `actionErrorState` by `scopeKey`. Left unweakened pending post-Step-3 test settle update.
3. **External capabilities & legal approvals:** Live external website collection (`TN_BROWSER_ENABLED=0`), periodic monitoring (`TN_MONITORING_ENABLED=0`), real NCRP sample exports, live blacklist/RDAP feeds, and legally approved Section 79(3)(b) templates remain disabled/unsupplied.
4. **Future bundle polish:** Lazy-loading `en.json`/`ta.json` would reduce `index` chunk well below `500 kB`; `vendor-charts` (`507.04 kB`) reflects Recharts' baseline size.
5. **Tamil `dashboard-en/ta` chart data values:** Internal enum values like `Completed`, `Low`, `Phishing` remain English inside Recharts series keys on `ConnectedDashboard` until localized per-enum maps are added.

---

## 7. Individual Commit Log (One File = One Commit)

| Commit | File | Summary |
|---|---|---|
| `4e6eacc` | `frontend/src/features/dashboard/charts/CategoryBarChart.tsx` | Narrow-viewport horizontal bars + remount `key` fix |
| `01fc4a6` | `frontend/src/styles/components.css` | Scope tablist bottom border away from button tab rows |
| `0112b1c` | `frontend/src/styles/shell.css` | Tightened sidebar spacing for `1366 px` |
| `e3555fc` | `frontend/src/routes/index.tsx` | Removed ineffective `lazy()` imports (0 warnings) |
| `bad01a8` | `frontend/src/features/help/HelpCentrePage.tsx` | Operational scope & limitations topic in API mode |
| `db546ee` | `frontend/src/i18n/locales/en.json` | Polished remaining prototype wording in English |
| `25be37f` | `frontend/src/i18n/locales/ta.json` | Polished remaining prototype wording in Tamil (`2,617` parity) |
| *(this commit)* | `FRONTEND_REFINEMENT_REPORT.md` | Final Frontend Step 3 refinement report |

---

**Frontend Step 3 complete. Stopping here before deployment, README redesign, or final release.**
