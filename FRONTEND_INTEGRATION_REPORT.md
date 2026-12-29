# TN Cyber Intelligence — Frontend Backend API Integration Report (Step 2)

**Date:** 2026-12-29  
**Branch:** `main` (Step 1 end commit: `abe4bdc`; frozen backend: schema `v3`, 76 OpenAPI ops, 100/100 tests)  
**Scope:** Frontend only (`frontend/`). Zero edits to `backend/`, `README.md`, deployment scripts, `backend/tn_cyber.db`, or `backend/evidence/` (`user_version=1`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).

---

## 1. Exact 76-Operation API Coverage Matrix (Verified Against Live `app.openapi()`)

- **UI + Service Integrated:** **64 operations** (plus `GET /api/v1/collection/jobs/{job_id}` typed in `apiCollection.getJob` = **65** wired in `frontend/src/services/`)
- **Intentionally Workflow-Internal / Root (not exposed as raw buttons per §13):** **10 operations**
- **Available in Service Layer Only (no dedicated UI form yet):** **1 operation** (`POST /api/v1/processing/notice-templates`)
- **Total unique OpenAPI operations:** **`65 + 10 + 1 = 76`**

### System & Auth (5 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `GET` | `/` | Root metadata (not needed in UI) |
| `GET` | `/api/v1/health` | Integrated (`ConnectionStatusPage`, `ConnectedSystem`, `ConnectedDashboard`) |
| `POST` | `/api/v1/auth/login` | Integrated (`LoginPage`) |
| `POST` | `/api/v1/auth/officers` | Integrated (`ConnectedOfficerCreate`) |
| `POST` | `/api/v1/auth/logout` | Integrated (`OfficerProfileMenu`) |

### Complaints, Uploads & Indicators (6 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `POST` | `/api/v1/complaints/` | Integrated (`ConnectedComplaintCreatePage`) |
| `GET` | `/api/v1/complaints/` | Integrated (`ConnectedComplaintListPage`) |
| `GET` | `/api/v1/complaints/{complaint_id}` | Integrated (`ConnectedComplaintDetailPage`, now displays NCRP `source_metadata`) |
| `POST` | `/api/v1/uploads/complaints` | Integrated (`ConnectedComplaintImportPage`) |
| `POST` | `/api/v1/indicators/extract/{complaint_id}` | Integrated (`ConnectedComplaintDetailPage`) |
| `GET` | `/api/v1/indicators/` | Integrated (`ConnectedIndicatorListPage`, `ConnectedIndicatorDetailPage`, 5 expanded v2 types added) |

### Correlation & Standalone Analysis (10 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `POST` | `/api/v1/correlation/extract-pending` | Integrated (`ConnectedComplaintListPage` / correlation) |
| `GET` | `/api/v1/correlation/shared-indicators` | Integrated (`ConnectedCorrelationPage`) |
| `GET` | `/api/v1/correlation/clusters` | Integrated (`ConnectedCorrelationPage`, `ConnectedClusterDetailPage`) |
| `GET` | `/api/v1/correlation/graph` | Integrated (`ConnectedRelationshipGraphPage`) |
| `POST` | `/api/v1/analysis/website` | Workflow-internal (executed by LangGraph `website` agent) |
| `POST` | `/api/v1/analysis/domain` | Workflow-internal (executed by LangGraph `domain` agent) |
| `POST` | `/api/v1/analysis/infrastructure` | Workflow-internal (executed by LangGraph `domain` agent) |
| `POST` | `/api/v1/analysis/payment` | Workflow-internal (executed by LangGraph `payment` agent) |
| `GET` | `/api/v1/llm/health` | Workflow-internal (aggregated inside `/dashboard` `ollama` status) |
| `POST` | `/api/v1/llm/analyze` | Workflow-internal (executed by LangGraph `context` agent) |

### Investigations, Risk, Evidence, Reports, Review, Audit & Dashboard (16 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `POST` | `/api/v1/investigations` | Integrated (`ConnectedInvestigationCreatePage`) |
| `GET` | `/api/v1/investigations/{uid}` | Integrated (`ConnectedInvestigationDetailPage`) |
| `GET` | `/api/v1/investigations/{uid}/agents` | Integrated (`ConnectedInvestigationDetailPage`, `ConnectedAgentMonitorPage`) |
| `GET` | `/api/v1/investigations/{uid}/results` | Integrated (now maps `payment_risk`, `website_intel_ids`, `classification_ids`) |
| `POST` | `/api/v1/investigations/{uid}/cancel` | Integrated (`ConnectedInvestigationDetailPage`) |
| `GET` | `/api/v1/complaints/{cid}/risk-history` | Integrated (`ConnectedRiskRepositoryPage`, `ConnectedRiskDetailPage`) |
| `GET` | `/api/v1/investigations/{uid}/evidence` | Integrated (`ConnectedEvidenceListPage` + live count fix on `ConnectedInvestigationDetailPage`) |
| `POST` | `/api/v1/investigations/{uid}/evidence` | Integrated (`ConnectedEvidenceListPage`) |
| `GET` | `/api/v1/evidence/{eid}/verify` | Integrated (`ConnectedEvidenceDetailPage`, `ConnectedEvidenceIntegrityPage`, `ConnectedReviewDetailPage`) |
| `GET` | `/api/v1/evidence/{eid}/download` | Integrated (`ConnectedEvidenceDetailPage`) |
| `GET` | `/api/v1/investigations/{uid}/report` | Integrated (`ConnectedReportDetailPage`) |
| `GET` | `/api/v1/investigations/{uid}/report.pdf` | Integrated (`ConnectedReportDetailPage`) |
| `POST` | `/api/v1/investigations/{uid}/review` | Integrated (`ConnectedReviewDetailPage`, now shows explicit self-review `403` message) |
| `GET` | `/api/v1/audit` | Integrated (`ConnectedAuditList`) |
| `GET` | `/api/v1/dashboard` | Integrated (`ConnectedDashboard`, `ConnectedSystem`) |
| `GET` | `/api/v1/dashboard/investigations` | Integrated (`ConnectedInvestigationListPage`, `ConnectedReviewQueuePage`, `ConnectedReportListPage`) |

### Step 2 — Intelligence Repository (8 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `GET` | `/api/v1/intelligence/blacklist` | Integrated (`ConnectedIntelligenceRepositoryPage` — Blacklist tab) |
| `POST` | `/api/v1/intelligence/blacklist/import` | Integrated (`ConnectedIntelligenceRepositoryPage` — Authorised Import tab) |
| `GET` | `/api/v1/intelligence/blacklist/lookup` | Integrated (`ConnectedIntelligenceRepositoryPage` — Lookup form) |
| `GET` | `/api/v1/intelligence/indicators/status` | Integrated (`ConnectedIntelligenceRepositoryPage` — Indicator Statuses tab) |
| `PUT` | `/api/v1/intelligence/indicators/status` | Integrated (`ConnectedIntelligenceRepositoryPage` — Update Status form) |
| `POST` | `/api/v1/intelligence/correlation/lookalikes` | Integrated (`ConnectedIntelligenceRepositoryPage` — Look-alike Leads tab) |
| `GET` | `/api/v1/intelligence/infrastructure/relations` | Integrated (`ConnectedIntelligenceRepositoryPage` — Infrastructure Relations tab) |
| `POST` | `/api/v1/intelligence/infrastructure/correlate` | Workflow-internal (executed during investigation `domain` step) |

### Step 2 — Controlled Collection (5 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `POST` | `/api/v1/collection/website` | Integrated (`ConnectedWebsiteIntelPage` — Collection tab, accurate `disabled` state) |
| `POST` | `/api/v1/collection/domain` | Integrated (`ConnectedWebsiteIntelPage` — Collection tab, accurate `disabled` state) |
| `GET` | `/api/v1/collection/jobs` | Integrated (`ConnectedWebsiteIntelPage` — Jobs table) |
| `GET` | `/api/v1/collection/jobs/{job_id}` | Typed service helper (`apiCollection.getJob`) |
| `POST` | `/api/v1/collection/jobs/{job_id}/cancel` | Integrated (`ConnectedWebsiteIntelPage` — Cancel job button) |

### Step 3 — Processing, Verification, Records & Notices (18 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `GET` | `/api/v1/processing/scoring-configs` | Integrated (`ConnectedRiskConfigPage`) |
| `POST` | `/api/v1/processing/scoring-configs` | Integrated (`ConnectedRiskConfigPage` — validated versioned creation + confirm step) |
| `GET` | `/api/v1/processing/taxonomy` | Integrated (`ConnectedRiskConfigPage`, `ConnectedClassificationsPage`) |
| `POST` | `/api/v1/processing/taxonomy` | Integrated (`ConnectedRiskConfigPage`) |
| `GET` | `/api/v1/processing/classifications` | Integrated (`ConnectedClassificationsPage`, `ConnectedNoticesPage`) |
| `POST` | `/api/v1/processing/classifications` | Workflow-internal (created automatically during investigation) |
| `GET` | `/api/v1/processing/classifications/{cid}` | Integrated (`ConnectedClassificationsPage` — detail + review history) |
| `POST` | `/api/v1/processing/classifications/{cid}/verify` | Integrated (`ConnectedClassificationsPage` — all 5 decisions, per-flag verdicts, self-review `403`) |
| `GET` | `/api/v1/processing/website-intel` | Integrated (`ConnectedWebsiteIntelPage`) |
| `POST` | `/api/v1/processing/website-intel` | Workflow-internal (created automatically for every URL per complaint) |
| `GET` | `/api/v1/processing/website-intel/export` | Integrated (`ConnectedWebsiteIntelPage` — CSV, XLSX, JSON downloads) |
| `GET` | `/api/v1/processing/website-intel/{wid}` | Integrated (`apiProcessing.getWebsiteIntel`; detail view displays selected record) |
| `GET` | `/api/v1/processing/notice-templates` | Integrated (`ConnectedNoticesPage`, deduplicated in-flight promise) |
| `POST` | `/api/v1/processing/notice-templates` | Typed service method (`apiProcessing.createNoticeTemplate`); admin form deferred |
| `GET` | `/api/v1/processing/notices` | Integrated (`ConnectedNoticesPage`) |
| `POST` | `/api/v1/processing/notices/draft` | Integrated (`ConnectedNoticesPage` — verified-only `409` handling) |
| `GET` | `/api/v1/processing/notices/{nid}/docx` | Integrated (`ConnectedNoticesPage` — verified OOXML `PK` magic) |
| `GET` | `/api/v1/processing/notices/{nid}/pdf` | Integrated (`ConnectedNoticesPage` — verified `%PDF-` magic) |

### Step 3 — Periodic Monitoring (8 ops)
| Method | Path | Frontend Coverage |
|---|---|---|
| `GET` | `/api/v1/monitoring/targets` | Integrated (`ConnectedMonitoringPage`) |
| `POST` | `/api/v1/monitoring/targets` | Integrated (`ConnectedMonitoringPage`) |
| `PATCH` | `/api/v1/monitoring/targets/{tid}` | Integrated (`ConnectedMonitoringPage` — enable/disable toggle) |
| `POST` | `/api/v1/monitoring/targets/{tid}/run` | Integrated (`ConnectedMonitoringPage` — accurate `disabled` state) |
| `POST` | `/api/v1/monitoring/targets/{tid}/cancel` | Integrated (`ConnectedMonitoringPage`) |
| `GET` | `/api/v1/monitoring/targets/{tid}/snapshots` | Integrated (`ConnectedMonitoringPage`) |
| `GET` | `/api/v1/monitoring/alerts` | Integrated (`ConnectedMonitoringPage`) |
| `GET` | `/api/v1/monitoring/alerts/export` | Integrated (`ConnectedMonitoringPage` — CSV, XLSX downloads) |

---

## 2. Integrated Operational Features & Pages

- **Existing pages upgraded:**
  - `ConnectedComplaintDetailPage.tsx`: Displays NCRP `sourceMetadata` + formatted expanded indicator types (`instagram_handle`, `facebook_profile`, `telegram_handle`, `whatsapp_link`, `payment_link`).
  - `ConnectedInvestigationDetailPage.tsx`: Fetches live `apiEvidence.list(uid)` (resolves the Step 1 `5` vs `6` snapshot-vs-manifest discrepancy!), shows `paymentRiskPct`, links to Website Intelligence & Classification Review.
  - `ConnectedSpecialistDetailPage.tsx`: Complete **Payment Intelligence** view (methods, gateway domains, beneficiaries, observed evidence vs suspected findings, weighted payment risk score, all triggered red flags with weight & evidence, beneficiary visibility, anonymous/suspicious indicators, gateway verification status, scoring config version — zero payment execution controls).
  - `ConnectedReviewDetailPage.tsx`: Properly detects `ApiError` `403` `"Independent reviewer required"` self-review denial.
- **6 New lazy-loaded operational modules integrated into existing sidebar groups:**
  - `/intelligence/repository` — `ConnectedIntelligenceRepositoryPage.tsx` (Digital Intelligence)
  - `/investigations/website-intel` — `ConnectedWebsiteIntelPage.tsx` (Investigation; visually separates Website Risk, Payment Risk, and AI Confidence)
  - `/reviews/classifications` — `ConnectedClassificationsPage.tsx` (Case Management)
  - `/notices` — `ConnectedNoticesPage.tsx` (Case Management; explicit legal draft disclaimer, DOCX/PDF downloads, no auto-send/blocking)
  - `/monitoring` — `ConnectedMonitoringPage.tsx` (Case Management; accurate disabled state, zero simulated alerts)
  - `/admin/risk-config` — `ConnectedRiskConfigPage.tsx` (Administration; admin-only versioned scoring configs + taxonomy, zero fake edit/delete ops)

---

## 3. Defects Discovered & Fixed During Step 2 Verification

1. **`t('save')` resolved to `"Save preferences"`** on the Indicator Status form → replaced with dedicated `v3.intel.updateStatusAction` (`"Update status"` / `"நிலையைப் புதுப்பி"`).
2. **`ApiError` vs `ServiceError` mismatch** prevented explicit `403` self-review and `409` unverified-notice messages from rendering → fixed in `ConnectedClassificationsPage.tsx`, `ConnectedReviewDetailPage.tsx`, and `ConnectedNoticesPage.tsx`.
3. **Active tab contrast defect** in `components.css`: `[role='tab'][aria-selected='true']` overrode `.btn.primary` text color to navy/sky-blue, rendering active tab buttons blank → scoped underline rule to `:not(.btn)` and enforced `color: var(--on-primary)` on `.btn.primary[role='tab'][aria-selected='true']`. Verified visually in both English light and Tamil dark screenshots.
4. **Frozen backend race condition caught live:** Two concurrent `GET /api/v1/processing/notice-templates` requests on an empty DB caused `ensure_default_templates(db)` in frozen `backend/app/services/notices.py` to throw `IntegrityError: UNIQUE constraint failed: notice_templates.code` (`500`). Mitigated cleanly on the frontend via session-epoch-scoped in-flight request deduplication in `v3Services.ts` without touching the frozen backend.
5. **Dropdown placeholder wording:** Replaced reused `"Choose a complaint…"` placeholder on `ConnectedNoticesPage.tsx` and `ConnectedClassificationsPage.tsx`.
6. **Hardcoded test ports fixed:** Updated `api-reviews.mjs` (`5183 → 0`) and `api-reports.mjs` (`5184 → 0`); updated `api-administration-live.mjs` OpenAPI count (`37 → 76`).

---

## 4. Verification Results

- **EN/TA key parity:** **`2,614` English keys / `2,614` Tamil keys** (`0` missing).
- **`npm run lint` (`eslint .`):** **PASS** (`0` errors, `0` warnings).
- **`npm run build` (`tsc --noEmit && vite build`):** **PASS in `2.63 s`** (`3,327` modules; lazy feature chunks `8.28 – 19.91 kB`; `services`: `221.17 kB`, gzip `60.56 kB`; `index`: `538.13 kB`, gzip `116.57 kB`).
- **Live isolated `v3` E2E verification (`verify_step2_live.mjs`):** **PASS (exit 0)**
  - `openApiOps: 76`
  - `multiWebsiteCount: 3` (all 3 URLs from 1 NCRP CSV upload consolidated automatically)
  - `liveEvidenceCount: 7` (matched live manifest count on Investigation Details)
  - `docxBytes: 1,437` (`PK` OOXML header verified)
  - `pdfBytes: 2,789` (`%PDF-` header verified)
  - Self-review `403` `"Independent reviewer required"` verified live
  - Independent reviewer verification + review history verified live
  - Blacklist import/lookup, indicator status persistence, look-alike leads, infrastructure tab, disabled collection & monitoring states, admin versioned scoring config & taxonomy creation all verified live
  - All 4 roles (`administrator`, `investigator`, `reviewer`, `analyst`) RBAC verified (`403` on `/admin/risk-config` for non-admins)
  - `pageErrors: 0`, `badResponses: 0`, `devTermHits: 0`, `axeViolationsTaDark: 0` (only console error was the intentional self-review `403` test)
- **Legacy Playwright regression suites (now unblocked via ephemeral port `0`):**
  - `node tests/api-reviews.mjs`: **PASS** (`4/4` axe checks = `0`, incl. dark Tamil 115%)
  - `node tests/api-reports.mjs`: **PASS** (`4/4` axe checks = `0`, incl. dark Tamil 115%)

Screenshots saved in `C:/Users/vasan/.gemini/antigravity/brain/8827708c-940a-4cca-8791-016f7f101a6f/scratch/step2/` (8 PNGs: `payment-intel`, `intel-repo`, `website-intel`, `website-intel-ta-dark`, `classifications`, `notices`, `monitoring`, `risk-config`).

---

## 5. Remaining Backend/External Limitations (Documented Honestly)

1. **Frozen backend race fix recommended (post-freeze):** `ensure_default_templates(db)` in `backend/app/services/notices.py` should handle concurrent `IntegrityError` (`INSERT OR IGNORE`). Frontend now deduplicates concurrent requests.
2. **Authorised external feeds/configs:** Website collection (`TN_BROWSER_ENABLED=0`) and periodic monitoring (`TN_MONITORING_ENABLED=0`) remain disabled by default; real NCRP exports, live feeds, and legally approved notice templates are not yet supplied.
3. **Unsupported backend CRUD (not fabricated in UI):** Officer directory/edit/reset, complaint edit/delete, alert acknowledgement endpoint, monitoring target delete, scoring config edit/delete (versioned create-only), and notice template management UI (`POST /processing/notice-templates` is typed in `apiProcessing`).
4. **Bundle optimization opportunity:** Lazy-loading `en.json`/`ta.json` and resolving `NotificationPanel`/`WorkspacePages` static+dynamic Vite warnings remain future optimizations.

---

## 6. Individual Commit Log (One File = One Commit)

| Commit | File | Summary |
|---|---|---|
| `37739f6` | `frontend/src/services/http/dto/complaints.ts` | Optional `source_metadata` on complaint DTO |
| `6cb80ec` | `frontend/src/services/http/mappers/complaints.ts` | Map NCRP `source_metadata` |
| `68591ae` | `frontend/src/services/http/dto/indicators.ts` | 5 expanded v2 indicator types |
| `571189b` | `frontend/src/services/http/dto/specialists.ts` | Payment methods & weighted payment risk DTO |
| `9b2c82a` | `frontend/src/services/http/mappers/specialists.ts` | Map payment risk red flags & Step 3 IDs |
| `e487187` | `frontend/src/services/http/mappers/investigationResults.ts` | Expose `paymentRisk`, `websiteIntelIds`, `classificationIds` |
| `bd1d770` | `frontend/src/services/http/dto/intelligence.ts` | DTOs for intelligence & collection APIs |
| `5ee6a72` | `frontend/src/services/http/dto/processing.ts` | DTOs for processing, notices & monitoring APIs |
| `8c8395f` | `frontend/src/services/http/v3Services.ts` | Typed HTTP services + in-flight template dedup |
| `050d70d` | `frontend/src/services/index.ts` | Export v2/v3 API service singletons |
| `52067d8` | `frontend/src/services/http/capabilities.ts` | Updated capability registry for v3 |
| `548a82e` | `frontend/src/styles/components.css` | Fix active button tab contrast |
| `e712143` | `frontend/src/features/complaints/connected/ConnectedComplaintDetailPage.tsx` | Render NCRP `source_metadata` & formatted indicator types |
| `6d37a0b` | `frontend/src/features/investigations/connected/ConnectedInvestigationDetailPage.tsx` | Live evidence count parity & v3 links |
| `a2298ae` | `frontend/src/features/investigations/connected/ConnectedSpecialistDetailPage.tsx` | Payment intelligence & weighted red flags |
| `16f6bfb` | `frontend/src/features/reviews/connected/ConnectedReviewDetailPage.tsx` | Explicit self-review `403` via `ApiError` |
| `f8784b3` | `frontend/src/features/intelligence/connected/ConnectedIntelligenceRepositoryPage.tsx` | Intelligence Repository workspace |
| `34cf2f9` | `frontend/src/features/investigations/connected/ConnectedWebsiteIntelPage.tsx` | Website Intelligence & collection workspace |
| `7e7f314` | `frontend/src/features/reviews/connected/ConnectedClassificationsPage.tsx` | Classification Review & verification workspace |
| `69105cb` | `frontend/src/features/reports/connected/ConnectedNoticesPage.tsx` | Draft Legal Notices workspace (DOCX/PDF) |
| `4893407` | `frontend/src/features/monitoring/connected/ConnectedMonitoringPage.tsx` | Monitoring & Alerts workspace (CSV/XLSX) |
| `ac0d4a4` | `frontend/src/features/admin/risk/ConnectedRiskConfigPage.tsx` | Admin Risk Configuration & taxonomy workspace |
| `d4541e1` | `frontend/src/config/navigation.ts` | Sidebar navigation integration |
| `fc5e734` | `frontend/src/routes/index.tsx` | Lazy-loaded v3 routes |
| `23f7471` | `frontend/src/i18n/locales/en.json` | English copy for v3 modules |
| `4f88db0` | `frontend/src/i18n/locales/ta.json` | Tamil copy matching exact key parity |
| `f33da31` | `frontend/tests/api-administration-live.mjs` | Updated OpenAPI op count (`37 → 76`) |
| `9a97574` | `frontend/tests/api-reviews.mjs` | Ephemeral port `0` |
| `e190699` | `frontend/tests/api-reports.mjs` | Ephemeral port `0` |
| *(this commit)* | `FRONTEND_INTEGRATION_REPORT.md` | Final Frontend Step 2 integration report |

---

**Frontend Step 2 complete. Stopping here before deployment or README redesign.**
