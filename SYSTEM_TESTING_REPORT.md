# TN Cyber Intelligence — Phase 6 System Testing Report

**Date:** 2026-12-28  
**Branch:** `main`  
**Starting HEAD:** `833d7de72fd0ee7024505e900c5cd264b0bfc68e` (`493` local commits ahead of `origin/main`)  
**Scope:** Consolidated Phase 6 system testing across backend, all 37 OpenAPI operations, real full-stack browser-through-Vite E2E, live Ollama availability/contract resilience, multilingual intelligence evaluation, evidence/Tamil PDF visual verification, database restart/backup/restore reliability, security, manual UAT checklist, performance baseline, and defect register.  
**Backend source / dependencies modified:** **None** (Phase 7 optimization and Phase 8 deployment were **not** started).  
**Production readiness verdict:** **NOT claimed.**

Supporting ledgers (referenced, not duplicated): [frontend/API_VERIFICATION_LEDGER.md](frontend/API_VERIFICATION_LEDGER.md), [frontend/API_ROUTE_VERIFICATION.md](frontend/API_ROUTE_VERIFICATION.md), [frontend/INTEGRATION_ACCEPTANCE.md](frontend/INTEGRATION_ACCEPTANCE.md), [frontend/API_MAPPING.md](frontend/API_MAPPING.md).

---

## 1. Executive Summary

| Area | Result | Evidence |
| --- | --- | --- |
| Existing backend `unittest` discovery (16 modules) | **63 / 63 PASS** (`15.778s`, exit `0`) | `python -m unittest discover -s tests -v` |
| All 37 OpenAPI operations runtime matrix | **37 / 37 PASS** (`34/34` bearer-protected unauth `401`, 3 public) | [backend/phase6_verify.py](backend/phase6_verify.py) |
| Frontend aggregate baseline (unchanged app source) | **47 / 47 PASS** (`29m8s`, exit `0`, reused from `833d7de`) | `npm run verify:frontend` |
| Real 20-step full-stack E2E (FastAPI + SQLite + Vite proxy) | **20 / 20 PASS** (`24.69s`, `0` page errors, exit `0`) | [frontend/tests/phase6-fullstack-live.mjs](frontend/tests/phase6-fullstack-live.mjs) |
| Live Ollama (`tn-cyber-ai`) inference | **BLOCKED** (3 verified blockers; see §4) | Host daemon, manifest, and RAM checks |
| Mock-Ollama contract & resilience paths | **7 / 7 PASS** (`ok`, `down`, `timeout`, `invalid_json`, `invalid_schema`, `hallucinated`, `truncated`) | [backend/phase6_verify.py](backend/phase6_verify.py) |
| 12-case multilingual eval (4 EN / 4 TA / 4 Tanglish) | Extraction **F1 = 1.00** (n=12), Flags **F1 = 1.00**, Category **91.67%** (11/12) | [backend/phase6_verify.py](backend/phase6_verify.py) |
| Evidence integrity, tamper, size & lifecycle locks | **PASS** (4 MiB exact `201`, 4 MiB+1 `422`, tamper `false`/`409`/`409`, audit row persisted, post-approve & post-return `409`) | [backend/phase6_verify.py](backend/phase6_verify.py) |
| Tamil PDF visual inspection (4 pages, `39,399` B) | **Visual PASS** (shaped Tamil renders cleanly; copy-paste `ToUnicode` & layout polish defects logged) | Inspected rendered pages 1–4 |
| DB restart, reconnection, backup & restore | **PASS** (`user_version=1`, subprocess counts match, restored DB SHA-256 matches backup) | [backend/phase6_verify.py](backend/phase6_verify.py) |
| Security & credential non-exposure | **PASS** (4-role RBAC, expired/forged/revoked `401`, no passwords/tokens in audit/report, zero mock fallback) | Both Phase 6 scripts |
| Normal DB & evidence directory integrity | **UNCHANGED** (`27DA8F52D41B3C8D8FAB5EC8E34FAB7978DC3304C6FF6B1B3CA33B1EFAAE597F`, `0` files) | SHA-256 + listing |

---

## 2. Complete Backend & 37-Operation Runtime Results

- **Existing suite:** `python -m unittest discover -s tests -v` (isolated temp `TN_DB_PATH`, `TN_OLLAMA_ENABLED=0`) passed **63 / 63 tests in 15.778s** across all 16 modules (`test_ai`, `test_api`, `test_auth`, `test_context`, `test_correlation`, `test_dashboard`, `test_domain`, `test_evidence`, `test_extraction`, `test_migration`, `test_payment`, `test_reports`, `test_review`, `test_risk`, `test_website`, `test_workflow`).
- **Consolidated 37-operation runtime verification** ([backend/phase6_verify.py](backend/phase6_verify.py)):
  - **Public (3):** `GET /` (`200`, `3.78 ms`), `GET /api/v1/health` (`200`, `3.99 ms`), `POST /api/v1/auth/login` (`401` bad creds, `200` for all 4 roles, `157.58 ms`).
  - **Auth & admin:** `POST /api/v1/auth/officers` (`201`×3, `409` dup, `403`×3 non-admin, `401`), `POST /api/v1/auth/logout` (`200`, revoked token subsequently `401`), `GET /api/v1/audit` (`200`, `403`×3 non-admin, `422` `limit=201`, `401` forged/revoked), `GET /api/v1/dashboard` (`200`, `401`), `GET /api/v1/dashboard/investigations` (`200`, `401`).
  - **Complaints & uploads:** `POST /api/v1/complaints/` (`201` EN/TA/TG, `409` dup, `403` analyst, `422` invalid), `GET /api/v1/complaints/` (`200`, `20.28 ms`), `GET /api/v1/complaints/{complaint_id}` (`200` TA, `404` missing, `422` malformed), `POST /api/v1/uploads/complaints` (`200` partial CSV `1/1/1`, `400` missing cols, `403` analyst).
  - **Indicators & correlation:** `POST /api/v1/indicators/extract/{complaint_id}` (`200`, `404`, `403`), `GET /api/v1/indicators/` (`200`), `POST /api/v1/correlation/extract-pending` (`200`, `403`), `GET /api/v1/correlation/shared-indicators` (`200`), `GET /api/v1/correlation/clusters` (`200`), `GET /api/v1/correlation/graph` (`200`).
  - **Five standalone analysis operations + utility:**
    - `POST /api/v1/analysis/website` (`200` HTML snapshot with `password_field`, `tls_verified: null`, `422` `javascript:` URL, `403` analyst)
    - `POST /api/v1/analysis/domain` (`200` RDAP/DNS `recent_registration`, `192.0.2.10` classified `private` under Python 3.13, `422` bad host)
    - `POST /api/v1/analysis/infrastructure` (`200` shared `192.0.2.10` & `AS64500`)
    - `POST /api/v1/analysis/payment` (`200` UPI URI + VPA + valid Base58Check, `account_verified: null`, `422` bad QR)
    - `GET /api/v1/llm/health` (`200`, `available: false`, `reason: "disabled"`)
    - `POST /api/v1/llm/analyze` (`200` Tamil fallback `language_hint: "Tamil/mixed"`, `403` analyst)
  - **Investigations, risk, evidence, reviews & reports:** `POST /api/v1/investigations` (`202` + idempotent replay, `404` missing complaint, `403` analyst), `GET /api/v1/investigations/{uid}` (`200`, `404`), `GET /api/v1/investigations/{uid}/agents` (`200`), `GET /api/v1/investigations/{uid}/results` (`200`), `POST /api/v1/investigations/{uid}/cancel` (`409` completed, `403` analyst), `GET /api/v1/complaints/{cid}/risk-history` (`200`; **note:** nonexistent `cid=999999` returned `200 []`, logged as `DEF-P6-04`), `GET /api/v1/investigations/{uid}/evidence` (`200`), `POST /api/v1/investigations/{uid}/evidence` (`201` valid & 4 MiB exact, `422` bad kind/empty source/bad Base64/4 MiB+1, `403` reviewer/analyst, `409` post-approval & post-return), `GET /api/v1/evidence/{eid}/verify` (`200` `intact: true` / tampered `false`, `404`), `GET /api/v1/evidence/{eid}/download` (`200` exact bytes, `409` tampered, `404`), `POST /api/v1/investigations/{uid}/review` (`200` approved/returned, `409` tampered evidence + duplicate, `403` investigator/analyst), `GET /api/v1/investigations/{uid}/report` (`200` preliminary & officer-reviewed, `38.92 ms`), `GET /api/v1/investigations/{uid}/report.pdf` (`200` `%PDF-`, `99.65 ms`, `39,399` B).

---

## 3. Real Full-Stack E2E (20/20 Steps)

Executed via `node tests/phase6-fullstack-live.mjs` against a fresh isolated SQLite DB, real FastAPI subprocess, and real Vite `/api/v1` proxy (zero mocks, zero fixture intercepts):

1–2. Admin login and browser-UI creation of `investigator`, `reviewer`, `analyst`.  
3–6. Investigator login; registered English, Tamil, and Tanglish complaints via UI; batch extracted indicators; verified shared indicators, correlation clusters, and relationship graph.  
7–10. Started real LangGraph investigation (`d6d165fdaeff`), polled completion, opened specialist intelligence (Tamil fallback context) and explainable risk assessment.  
11–14. Opened SQLite evidence manifest, uploaded synthetic JSON (`1dde61f19a2a`), verified SHA-256 on backend + browser Web Crypto (`MATCH`), downloaded raw bytes and verified byte-for-byte equality.  
15–17. Reviewer login; sequential evidence verification & approval decision; downloaded officer-reviewed JSON and PDF (`36,521` B, `%PDF-`).  
18–20. Analyst read-only access (hidden write controls + denied `/admin/officers/new`); admin dashboard refresh, audit log (`evidence_added`), and system health (`connected`, `disabled`); logout and verified server-side token revocation (`401`), zero mock DB init, zero token leaks, **`0` page errors**, **`24,689 ms`** total, browser JS heap **`106.8 MB`**.

*(Note: Previously verified `npm run verify:frontend` **47/47** covers unchanged frontend code including 245/245 route-by-role fixture checks and 41/41 invalid-ID checks.)*

---

## 4. Live Ollama Evaluation & Fallback Contracts

**Live `tn-cyber-ai` inference status: BLOCKED** (three verified host blockers; no model downloaded, no inference fabricated):
1. **Ollama daemon not running:** `http://127.0.0.1:11434/api/tags` and `/api/ps` both returned `WinError 10061` (connection refused).
2. **Model manifest absent:** Read-only check of `%USERPROFILE%\.ollama\models\manifests` found only `registry.ollama.ai/library/qwen2.5/1.5b` — no `tn-cyber-ai` manifest exists on disk.
3. **Host memory below safety floor:** Initial measured free RAM was **`705.4 MB` / `7,886.3 MB` (`91%` load)** — below the repository's own **`900 MB`** guard in `backend/evaluate_ai.py` and `backend/live_workflow.py` (later measured `990–1,001 MB` free / `87%` load).

**Controlled mock-Ollama contract verification (`backend/phase6_verify.py`, NOT live inference):** All **7/7** paths passed with exact expected `mode` / `fallback_reason`: `ok` → `ollama/null`, `down` → `fallback/unavailable`, `timeout` → `fallback/timeout`, `invalid_json` → `fallback/invalid_json` (`json_valid: false`), `invalid_schema` → `fallback/invalid_schema`, `hallucinated` → `fallback/ungrounded_indicator`, `truncated` → `fallback/truncated_response`. Unloading contract (`keep_alive: 0`) is enforced by `payload()` in `backend/app/agents/context.py`; live daemon unload timing requires running `backend/live_workflow.py` once `tn-cyber-ai` is installed and free RAM exceeds 900 MB.

---

## 5. Multilingual Intelligence Accuracy Evaluation

Evaluated **12 labeled synthetic complaints** (4 English, 4 Tamil, 4 Tanglish — the 6 existing cases from `backend/tests/multilingual.json` plus 6 additional cases) using the deterministic extraction and fallback rules (`backend/phase6_verify.py`). **Limitation:** This is a small synthetic evaluation set and does **not** establish production-level AI accuracy.

| Metric | TP | FP | FN | Precision | Recall | F1 / Accuracy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Indicator extraction (`url`, `email`, `phone`, `upi`) | 23 | 0 | 0 | 1.0000 | 1.0000 | **F1 = 1.0000** |
| Deterministic flags (`urgency`, `credential_request`, `advance_fee`) | 16 | 0 | 0 | 1.0000 | 1.0000 | **F1 = 1.0000** |
| Deterministic category accuracy (12 cases) | — | — | — | — | — | **91.67%** (11/12) |

Per-language breakdown: English `n=4` (`TP=7, FP=0, FN=0, cat_ok=3/4` — `"Urgent refund link..."` fell back to `unknown`, logged as `DEF-P6-03`); Tamil `n=4` (`TP=8, FP=0, FN=0, cat_ok=4/4`); Tanglish `n=4` (`TP=8, FP=0, FN=0, cat_ok=4/4`). Duplicate URL normalization (`HTTPS://DUP.EXAMPLE/pay` + `https://dup.example/pay`) yielded **1** deduplicated URL.

Standalone offline checks also verified benign HTML inspection (`password_field`, `tls_verified: null`, no `<script>` execution), supplied RDAP/DNS (`recent_registration`, `192.0.2.10`), shared infrastructure grouping (`AS64500`, `192.0.2.10`), and payment URI/VPA/Base58Check syntax (`account_verified: null`).

---

## 6. Evidence, Tamil PDF Visual Inspection & Database Reliability

- **Evidence & review locks:** Verified exact 4 MiB (`4,194,304` B) upload `201`, `4,194,305` B rejected `422`, invalid Base64/kind/empty source `422`, byte-exact download, 1-byte isolated DB BLOB tamper (`verify` → `{"intact": false}`, `download` → `409`, `approve` → `409`, `approval_integrity_failure` persisted in `audit_events`), post-approval upload `409`, and post-return upload `409`.
- **Tamil PDF visual inspection (`phase6_tamil_report.pdf`, 4 pages, `39,399` B):**
  - **Visual rendering (`page_image`): PASS.** All 4 rendered pages inspected at high resolution. Tamil Unicode strings on Pages 1–2 (`என் வங்கிக் கணக்கு முடக்கப்படும் என்று கூறி உடனே ஓடிபி கேட்டார்கள்…`, `பணம்`, `மற்றும்`, `அனுப்பச் சொன்னார்கள்`) display accurate ligatures, vowel signs, and pulli marks with **no tofu boxes (`□`) or broken shaping**. Headers, footers, disclaimers, SHA-256 digests, and page numbers (`1`–`4`) render cleanly.
  - **Extracted text (`page_text`) & layout notes:** Copy-paste text extraction maps several shaped Tamil glyphs to Private Use Area codepoints (`\ue000`–`\ue009`) and outputs visual-order `ெ` (`DEF-P6-02`). On Page 3→4, the `payment` execution row splits across the page break, and nested JSON sections print raw Python `repr()` dicts (`DEF-P6-06`).
- **Database reliability:** Confirmed `PRAGMA user_version == 1`, separate-subprocess restart persistence (`complaints: 4`, `indicators: 14`, `cases: 2`, `artifacts: 12`, `officer_reviews: 2`, `audit_events: 93`), and backup → mutate → restore copy verification (SHA-256 match and restored complaint count `4`).

---

## 7. Security Verification

- **Server-side RBAC:** Verified `403` for non-admin on `/auth/officers` and `/audit`, `403` for analyst on all write/analysis endpoints, `403` for reviewer on evidence upload, `403` for investigator/analyst on review decisions.
- **Token lifecycle:** Verified `401` on all **34/34** bearer-protected endpoints without token, forged token `401`, expired DB token `401`, and revoked token after `POST /auth/logout` `401`.
- **Storage & exposure hygiene:** Zero plaintext passwords or bearer tokens in audit logs, JSON reports, or web storage; zero `tnci.mock.database` initialization in API mode; `<script>` payloads in complaint HTML snapshots are parsed inertly without execution.
- **Existing governance limits unchanged:** No officer lifecycle CRUD, no server audit detail/export or tamper-evident log, no complaint edit endpoint, no immutable report snapshots, no server-enforced self-review independence, no notifications service, no host telemetry.

---

## 8. Performance Baseline (Sequential, ASUS VivoBook 8 GB)

| Measurement | Observed Value |
| --- | --- |
| CPU / Logical threads | Intel64 Family 6 Model 140 Stepping 1 (`8` threads) |
| Total system RAM | **7,886.3 MB** |
| Free RAM (initial / phase6_verify start / end) | **705.4 MB** (`91%`) / **1,001.2 MB** (`87%`) / **990.8 MB** (`87%`) |
| Backend process RSS (before / after 37-op run) | **151.5 MB** / **174.7 MB** |
| Frontend browser JS heap (after 20-step E2E) | **106.8 MB** |
| Ollama process memory | Not measured (daemon stopped, `tn-cyber-ai` absent) |
| `GET /` / `GET /api/v1/health` | **3.78 ms** / **3.99 ms** |
| `POST /api/v1/auth/login` (Argon2id) | **157.58 ms** |
| `GET /api/v1/complaints/` / `GET /api/v1/dashboard` | **20.28 ms** / **20.25 ms** |
| Full Tamil LangGraph investigation (10 agents, fallback) | **442.36 ms** |
| JSON report / Tamil PDF generation (`39,399` B) | **38.92 ms** / **99.65 ms** |
| Real 20-step full-stack browser E2E total | **24,689 ms** |

---

## 9. Confirmed Defect & Observation Register (for Phase 7)

| ID | Severity | Area | Finding | Proposed Phase 7 Fix |
| --- | --- | --- | --- | --- |
| `DEF-P6-01` | **Medium** | Live Ollama | `tn-cyber-ai` manifest absent (only `qwen2.5:1.5b` present), daemon not running, and host RAM dropped to `705.4 MB` free (`< 900 MB` safety floor). | Provision/register `tn-cyber-ai` (or explicitly approve `qwen2.5:1.5b` config), free RAM ≥ 900 MB, and run `backend/live_workflow.py` + `evaluate_ai.py --live`. |
| `DEF-P6-02` | **Medium** | Tamil PDF text layer | Visual Tamil glyphs render accurately, but PDF copy-paste text extraction produces PUA codepoints (`\ue000`–`\ue009`) and visual-order `ெ`. | Evaluate improved font `ToUnicode` CMap / shaping output while preserving visual Tamil rendering and directing machine consumers to JSON export. |
| `DEF-P6-03` | **Low** | Context fallback & risk keywords | `context.py` `fallback()` omits `"refund"` from `payment` category (11/12 accuracy); `risk.py` checks `"உடனே"` / `"கடவுச்சொல்"` but omits `"ஓடிபி"`, `"முன்பணம்"`, `"udane"`, `"otp share"`, `"munpanam"`. | Align bilingual fallback/risk keyword lists with unit tests. |
| `DEF-P6-04` | **Low** | API consistency | `GET /api/v1/complaints/{cid}/risk-history` returns `200 []` for nonexistent complaint IDs instead of `404`. | Verify complaint existence or explicitly document `200 []` contract. |
| `DEF-P6-05` | **Low** | Domain IP classification | `domain.py` classifies RFC 5737 `192.0.2.10` as `"private"` due to Python 3.13 `ip_address.is_private` ordering. | Check `is_global` / explicit documentation-range handling if RFC 5737 labeling matters. |
| `DEF-P6-06` | **Low** | PDF layout polish | `payment` execution row splits across page 3→4, and nested JSON sections print raw Python `repr()` dicts. | Add keep-together block guards and structured key/value formatting. |

No **Critical** or **High** defects were identified in the tested scope.

---

## 10. Manual User Acceptance Checklist (Requires Owner Confirmation)

*Automated browser testing covered functional flows; human sign-off below is **not** fabricated:*

- [ ] **Administrator** (`http://127.0.0.1:5173/dashboard`, `/admin/officers/new`, `/admin/audit`, `/admin/system`): verify dashboard layout, officer creation form clarity, Tamil typography, audit JSON export, and health diagnostics.
- [ ] **Investigator** (`/complaints/new`, `/complaints/import`, `/intelligence/correlation`, `/intelligence/graph`, `/investigations/new`, `/evidence`): register a realistic synthetic Tamil/Tanglish case, inspect graph readability, upload & verify an evidence file, confirm locked notice after review.
- [ ] **Reviewer** (`/reviews`, `/reviews/:uid`): verify evidence integrity warning clarity, local checklist ergonomics, and approved/returned report banners.
- [ ] **Analyst** (`/dashboard`, `/reports/:uid`): confirm read-only clarity, hidden write controls, and readable bilingual report/PDF download.
- [ ] **Owner sign-off:** native-language Tamil UI/PDF editorial review and live `tn-cyber-ai` evaluation when RAM allows.

---

## 11. Reproducible Commands

```powershell
# Complete existing backend suite (63/63)
Set-Location backend; $env:TN_DB_PATH="$env:TEMP\tnci-p6.sqlite3"; $env:TN_OLLAMA_ENABLED="0"; .\venv\Scripts\python.exe -m unittest discover -s tests -v

# Consolidated 37-op runtime, tamper, DB reliability, mock-Ollama & 12-case eval
Set-Location backend; .\venv\Scripts\python.exe phase6_verify.py

# Real 20-step full-stack browser-through-Vite E2E
Set-Location frontend; node tests/phase6-fullstack-live.mjs

# Reused baseline frontend aggregate (47/47)
Set-Location frontend; npm.cmd run verify:frontend
```

---

## 12. Phase 6 & Phase 7 Readiness Verdict

- **Phase 6 System Testing Verdict:** **COMPLETE WITH DOCUMENTED BLOCKERS** — backend (`63/63`), all **37/37** OpenAPI operations, real 20-step full-stack E2E (`20/20`), mock-Ollama contracts (`7/7`), multilingual rule evaluation (`n=12`), Tamil PDF visual check, DB restart/backup/restore, and security checks all passed with zero Critical/High defects. Live `tn-cyber-ai` inference remains **blocked** until the model manifest is provisioned, the daemon is running, and free RAM exceeds 900 MB.
- **Phase 7 Readiness Verdict:** **READY** for optimization, PDF copy-paste/layout polish, keyword alignment, bundle splitting, and security hardening once the owner prioritizes `DEF-P6-01` through `DEF-P6-06` and completes manual UAT.

> **Phase 7 update (2026-12-28):** See [FINAL_HARDENING_REPORT.md](FINAL_HARDENING_REPORT.md). `DEF-P6-02` through `DEF-P6-06` are **RESOLVED** (PDF `/ActualText` logical Tamil spans & structured layout, context-aware multilingual keywords with `100%` 12-case category accuracy, `risk-history` `404`/`200 []`, RFC 5737/3849 `"documentation"` IP classification, `nosniff` header on PDF download), frontend main bundle reduced **`1,773.66 kB` → `497.63 kB` (`-71.9%`)**, backend regression passes **`66/66`**, `phase6_verify.py` passes **`37/37`**, and real 20-step full-stack E2E passes **`20/20`** (`85.0 MB` JS heap). `DEF-P6-01` remains **blocked** by host free RAM (`700.1 MB` at start), stopped Ollama daemon, and absent `tn-cyber-ai` manifest (root `Modelfile` and local `qwen2.5:1.5b` base model confirmed present).
