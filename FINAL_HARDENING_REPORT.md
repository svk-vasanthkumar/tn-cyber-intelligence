# TN Cyber Intelligence — Phase 7 Final Hardening Report

**Date:** 2026-12-28  
**Branch:** `main`  
**Starting HEAD:** `96d08660aabac123884bd0da0fadbca2f9176d93` (`496` local commits ahead of `origin/main`)  
**Scope:** Consolidated Phase 7 fixes, frontend bundle optimization, PDF Unicode/formatting improvements, security hardening, and final sequential regression testing on the 8 GB ASUS VivoBook.  
**Production readiness verdict:** **NOT claimed** (hackathon-ready local prototype; Phase 8 deployment was **not** started).

See [SYSTEM_TESTING_REPORT.md](SYSTEM_TESTING_REPORT.md) for the Phase 6 baseline, and [frontend/API_VERIFICATION_LEDGER.md](frontend/API_VERIFICATION_LEDGER.md), [frontend/API_ROUTE_VERIFICATION.md](frontend/API_ROUTE_VERIFICATION.md), and [frontend/INTEGRATION_ACCEPTANCE.md](frontend/INTEGRATION_ACCEPTANCE.md) for supporting ledgers.

---

## 1. Resolution Status of All Six Phase 6 Findings

| ID | Original Severity | Status | Resolution |
| --- | --- | --- | --- |
| `DEF-P6-01` | Medium | **BLOCKED (host RAM / daemon / manifest)** | Located root [Modelfile](Modelfile) (`FROM qwen2.5:1.5b`, `num_ctx 2048`, `num_thread 4`, `temperature 0.1`, `num_predict 512`) and confirmed local `qwen2.5:1.5b` manifest exists with `OLLAMA_MODELS`/`OLLAMA_HOST` unset. Daemon is stopped (`WinError 10061`) and host free RAM dropped to **`700.1 MB` (`91%` load)** — below both the `900 MB` repo safety floor and the preferred `2–3 GB`. No model downloaded; no unrelated process killed; exact owner restoration commands provided in §2. |
| `DEF-P6-02` | Medium | **RESOLVED (PDF `/ActualText`)** | Wrapped shaped `TNTamil` runs in standard PDF 1.5 `/Span << /ActualText <FEFF...> >> BDC ... EMC` UTF-16BE spans in [backend/app/services/reports.py](backend/app/services/reports.py). Visually inspected rendered pages 1–8: **crisp Tamil shaping preserved**, AND extracted `page_text` now returns exact logical Tamil Unicode with **zero PUA codepoints** and **zero broken visual-order `ெ`**. |
| `DEF-P6-03` | Low | **RESOLVED** | Aligned context-aware multilingual patterns in [context.py](backend/app/agents/context.py), [risk.py](backend/app/agents/risk.py), and [payment.py](backend/app/agents/payment.py) (`refund` in scam context, `ஓடிபி`, `முன்பணம்`, `udane`, `otp share`, `munpanam`) with word boundaries and negative benign controls. Risk weights and thresholds unchanged. 12-case category accuracy rose from **91.67% → 100.00% (12/12)**. |
| `DEF-P6-04` | Low | **RESOLVED (intentional API fix)** | [risk.py](backend/app/agents/risk.py) `GET /api/v1/complaints/{cid}/risk-history` now verifies complaint existence and returns **`404`** for nonexistent complaints while preserving **`200 []`** for existing complaints without risk history. |
| `DEF-P6-05` | Low | **RESOLVED** | [domain.py](backend/app/agents/domain.py) checks RFC 5737 IPv4 (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`) and RFC 3849 IPv6 (`2001:db8::/32`) before Python 3.13's `is_private`, returning **`"documentation"`** instead of `"private"`. Added tests for documentation, private, link-local, multicast, and reserved ranges. |
| `DEF-P6-06` | Low | **RESOLVED** | [reports.py](backend/app/services/reports.py) recursively formats nested dicts/lists as readable labeled lines (zero raw Python `repr()` dicts), keeps small record/execution blocks together across page breaks (zero split execution rows), and raises the section-heading orphan guard to `y < 165`. |

Additional Phase 7 improvements:
- **Security header parity:** Added `"X-Content-Type-Options": "nosniff"` to `GET /api/v1/investigations/{uid}/report.pdf` in [backend/app/api/reports.py](backend/app/api/reports.py) (matching `artifacts.py`).
- **Frontend bundle optimization:** Converted mock-mode route pages in [frontend/src/routes/index.tsx](frontend/src/routes/index.tsx) to `React.lazy(...)` with `<Suspense>` inside `CapabilityGate`, and added Rolldown `codeSplitting` vendor groups (`vendor-react`, `vendor-charts`, `vendor-flow`, `vendor-i18n`, `vendor-icons`) in [frontend/vite.config.js](frontend/vite.config.js).
- **Responsive resize polish (caught by regression):** Added `overflow-x: clip;` on `.dash-chart-body` in [frontend/src/styles/dashboard.css](frontend/src/styles/dashboard.css) to prevent transient Recharts `<ResponsiveContainer>` horizontal overflow during rapid `1920→390px` viewport resizes.

---

## 2. Live Ollama Status & Owner Action (`DEF-P6-01`)

- **Measured free RAM during Phase 7 start:** `700.1 MB` / `7,886.3 MB` (`91%` load). Later rose to `1,330.8–1,355.5 MB` (`82–83%`), still below the preferred `2–3 GB` for comfortable `qwen2.5:1.5b` inference.
- **Top RAM-consuming processes (not terminated):** `Memory Compression` (`490.9 MB`), `chrome` (multiple processes totaling ~**1,602 MB**), `language_server` (`296.1 MB`), `Antigravity` (`260.5 MB`), `MsMpEng` (`193.1 MB`), `TextInputHost` (`157.6 MB`), `CrossDeviceService` (`155.4 MB`), `dwm` (`148.4 MB`).
- **Owner recovery commands (close unused Chrome tabs first so free RAM ≥ 2 GB):**
  ```powershell
  # 1. Start the Ollama daemon (open Ollama desktop app)
  # 2. Restore custom model from existing local qwen2.5:1.5b (no download):
  ollama create tn-cyber-ai -f Modelfile
  # 3. Run live inference & LangGraph workflow verification:
  Set-Location backend
  $env:TN_OLLAMA_ENABLED="1"; $env:TN_OLLAMA_KEEP_ALIVE="0"
  .\venv\Scripts\python.exe live_workflow.py
  .\venv\Scripts\python.exe evaluate_ai.py --live
  ```
- **Mock-Ollama contract tests (NOT live inference):** **7 / 7 PASS** (`ok`, `down`, `timeout`, `invalid_json`, `invalid_schema`, `hallucinated`, `truncated`).

---

## 3. Multilingual Evaluation & PDF Verification

- **Deterministic multilingual eval (`n=12`: 4 EN / 4 TA / 4 Tanglish, small synthetic set — not production AI accuracy):**
  - Indicator extraction (`url`, `email`, `phone`, `upi`): TP=23, FP=0, FN=0 — **P=1.00, R=1.00, F1=1.00**.
  - Flags (`urgency`, `credential_request`, `advance_fee`): TP=16, FP=0, FN=0 — **P=1.00, R=1.00, F1=1.00**.
  - Category accuracy: **100.00% (12/12)** (up from **91.67%**, 11/12).
  - Benign controls (`test_ai.py`, `test_risk.py`): `"I received a normal refund from the store after returning shoes."` → `unknown`, score `0`; `"I updated my password in account settings."` → no `credential_request` flag.
  - Note: Tamil phishing complaint risk score rose from **`39 (Medium)` → `59 (High)`** now that `ஓடிபி` correctly triggers `credential request` (+20 pts).
- **PDF visual & text-extraction inspection (`phase7_final_tamil.pdf`, 8 pages, `41,844` B):**
  - **Visual (`page_image`): PASS.** Crisp Tamil glyphs, vowel signs, pulli marks, ligatures, headers, footers, disclaimers, SHA-256 digests, and page numbers (`1`–`8`).
  - **Extracted text (`page_text`): PASS.** Clean logical Tamil Unicode (`என் வங்கிக் கணக்குமுடக்கப்படும் என்றுகூறிஉடனே ஓடிபிகேட்டார்கள்.`) — zero PUA characters and zero visual-order `ெ`.
  - **Layout:** Zero raw Python `repr()` dicts; zero split execution rows; `Linked Groups` starts cleanly on Page 2 and `Automated Suggestions` on Page 4 (note: oversized `Priority` dict still starts its heading on Page 4 before its multi-line body flows to Page 5 — minor aesthetic item).

---

## 4. Before / After Performance & Bundle Comparison

| Metric | Phase 6 Baseline | Phase 7 Measured | Change |
| --- | ---: | ---: | ---: |
| Frontend main entry chunk (`index-*.js`, raw) | `1,773.66 kB` | **`497.63 kB`** | **`-71.9%`** |
| Frontend main entry chunk (`index-*.js`, gzip) | `471.40 kB` | **`109.02 kB`** | **`-76.9%`** |
| Total frontend JS output (all 102 chunks) | single large entry + lazy | `2,428.10 kB` raw / `697.55 kB` gzip | Split on demand |
| Frontend production build time | `4.55s` | **`2.45s`–`3.33s`** | Faster |
| `npm run verify:frontend` duration | `29m8s` (47/47) | **`15m54s`** (46/47 + targeted fix) | **`-45.4%`** |
| Real 20-step full-stack E2E duration | `24,689 ms` | **`21,654 ms`** | **`-12.3%`** |
| Browser JS heap (after 20-step E2E) | `106.8 MB` | **`85.0 MB`** | **`-20.4%`** |
| Backend RSS (before / after 37-op run) | `151.5` / `174.7 MB` | `151.7` / `174.4 MB` | Steady |
| `GET /api/v1/health` | `3.99 ms` | `4.65 ms` | Steady |
| `POST /api/v1/auth/login` (Argon2id) | `157.58 ms` | `165.53 ms` | Steady |
| `GET /api/v1/complaints/` / `GET /api/v1/dashboard` | `20.28` / `20.25 ms` | `19.47` / `32.03 ms` | Steady |
| Full Tamil LangGraph investigation (fallback) | `442.36 ms` | **`401.64 ms`** | Steady |
| JSON report / Tamil PDF generation | `38.92` / `99.65 ms` | `33.01` / `98.92 ms` | Steady |
| Ollama memory / live inference duration | Not run (blocked) | Not run (blocked) | See §2 |

*Honest bundle note:* Two Rollup advisories (`INEFFECTIVE_DYNAMIC_IMPORT`) remain because `NotificationPanel.tsx` is statically imported by `AppShell.tsx` and `WorkspacePages.tsx` by `AuthGuards.tsx`. The `vendor-charts` (`507.04 kB`) and `vendor-flow` (`191.39 kB`) chunks are isolated from the initial entry.

---

## 5. Security Verification & Remaining Limitations

- **Verified:** Opaque 32-byte bearer tokens hashed with SHA-256 in `officer_sessions`, Argon2id password hashing with dummy check, server-side expiration/revocation (`401`), login rate limit (`15/60s`, `429`), 4-role RBAC across all 37 OpenAPI ops (`34/34` unauth `401`), `BodyLimit`, 4 MiB evidence cap, SHA-256 tamper rejection, `X-Content-Type-Options: nosniff` on **both** evidence and PDF downloads, `ALLOWED_ORIGINS` restricted to localhost `5173`, `allow_credentials=False`, Vite proxy scoped strictly to `/api/v1`, external intelligence disabled by default, inert HTML parsing (`DOMParser` / `HTMLParser`), CSV formula sanitization, zero credentials in audit/reports, zero mock DB initialization in API mode, backup/restore SHA-256 integrity.
- **Remaining documented limitations (not production police deployment ready):**
  - Live `tn-cyber-ai` runtime evaluation pending host RAM + model restoration (`DEF-P6-01`).
  - No server-enforced independent (self-review) check, review checklist persistence, or `rejected` decision.
  - No immutable/digitally signed report snapshots or officer lifecycle CRUD.
  - No dedicated server audit detail/export or cryptographic append-only audit log.
  - No production identity management, TLS termination, reverse-proxy hardening, or host telemetry/notifications.
  - No full legal chain-of-custody certification.
  - Oversized `Priority` heading may sit above a page break in multi-page PDFs (cosmetic).

---

## 6. Final Regression Results

| Suite | Result | Notes |
| --- | --- | --- |
| Backend `unittest discover -s tests -q` | **66 / 66 PASS** (`6.881s`, exit `0`) | +3 new test methods (`test_context_aware_refund_and_benign_controls`, `test_multilingual_context_flags`, `test_actual_text_and_nested_formatting`) + expanded `test_domain.py`. |
| `backend/phase6_verify.py` | **37 / 37 PASS** (exit `0`) | All 37 OpenAPI ops, `risk-history` `404`/`200 []`, RFC 5737 `"documentation"`, tamper/lock, restart/backup/restore, 7/7 mock-Ollama contracts, 12-case eval `100%` category accuracy. |
| `frontend/tests/phase6-fullstack-live.mjs` | **20 / 20 PASS** (`21.65s`, exit `0`) | Zero page errors, JS heap `85.0 MB`, PDF `39,787` B. |
| `npm run verify:frontend` (aggregate) | **46 / 47 PASS** (`15m54s`, exit `1`) | Caught transient Recharts resize overflow on `/dashboard` at `390px` in `test:quality`. |
| Post-fix `dashboard.css` verification | **PASS** (exit `0`) | `lint` (0 errors), `build` (`2.45s`), `test:quality` (43/43 routes, 0 axe, 0 overflow `1920–390px`), `test:dashboard` (6 axe, 0 violations). |

---

## 7. Manual User Acceptance Checklist (Owner Confirmation Pending)

- [ ] **Administrator:** `/login` → `/dashboard` → `/admin/officers/new` → `/admin/audit` → `/admin/system` (confirm layout, Tamil labels, audit JSON export, health status).
- [ ] **Investigator:** `/complaints/new` → extract → `/intelligence/correlation` → `/investigations/new` → `/evidence` upload & verify (confirm lock after review).
- [ ] **Reviewer:** `/reviews` → `/reviews/:uid` verify evidence, checklist, approve/return, `/reports/:uid` JSON/PDF download & copy-paste Tamil check.
- [ ] **Analyst:** `/dashboard` → `/intelligence/correlation` → `/intelligence/graph` → `/reports/:uid` (confirm hidden write controls & denied mutation route).
- [ ] **Bilingual & theme check:** Toggle English/Tamil and light/dark mode across desktop & mobile widths.
- [ ] **Live AI check:** Restore `tn-cyber-ai` via `ollama create tn-cyber-ai -f Modelfile` with ≥ 2 GB free RAM and run `live_workflow.py` + `evaluate_ai.py --live`.

---

## 8. Phase 8 Handoff

Phase 7 is **COMPLETE WITH DOCUMENTED HARDWARE/LIVE-AI BLOCKER** (`DEF-P6-01`). All code fixes (`DEF-P6-02` through `DEF-P6-06`), PDF `nosniff` header hardening, bundle splitting (`-71.9%` main entry raw / `-76.9%` gzip), and responsive chart overflow polish are verified. Phase 8 (deployment packaging/demo readiness) may begin once the owner completes manual UAT and restores/evaluates `tn-cyber-ai` when RAM allows.
