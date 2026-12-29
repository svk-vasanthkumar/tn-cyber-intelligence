# TN Cyber Intelligence — Final Backend Verification & Optimization Report (Step 4)

**Date:** 2026-12-29  
**Branch:** `main` (Step 3 end commit: `281d827`)  
**Target Hardware:** Intel Core i5-1135G7, 8 GB RAM (`7,886.3 MB`), Intel Iris Xe, Windows, local Ollama `tn-cyber-ai:latest` (`qwen2.5:1.5b`, CPU-only: `num_gpu=0`, `num_thread=4`)  
**Scope:** Backend only. Zero frontend, UI, README, or deployment edits. Zero new Python dependencies (`pip check`: **No broken requirements found.**).  
**Production Data Preservation:** `backend/tn_cyber.db` and `backend/evidence/` remained untouched throughout Steps 1–4 (`user_version=1`, `journal_mode=delete`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).

**Companion Deliverables:**
- [BACKEND_API_CONTRACT.md](BACKEND_API_CONTRACT.md) — Complete contract for all 76 OpenAPI operations + frontend integration updates.
- [BACKEND_REQUIREMENT_MATRIX.md](BACKEND_REQUIREMENT_MATRIX.md) — Clause-by-clause status for `B(a)–B(p)`, `C`, and `D`.

---

## 1. Confirmed Defects Found & Fixed in Step 4

| Commit | File | Fix |
|---|---|---|
| `d518ad4` | `backend/app/services/collector.py` | Hardened headless Edge/Chrome screenshot isolation flags (`--disable-dev-shm-usage`, `--no-default-browser-check`, `--disable-default-apps`, `--disable-component-update`, `--disable-translate`, `--disable-features=DownloadBubble,DownloadBubbleV2,TranslateUI`, `--mute-audio`) and replaced `subprocess.run` timeout with `Popen` + Windows `taskkill /F /T /PID` child-process-tree cleanup. |
| `95e6a18` | `backend/app/services/monitoring.py` | Added open-alert deduplication keyed by `(target_id, change_type, details.current)` so flapping targets do not generate duplicate unacknowledged alerts. |
| `df28a92` | `backend/app/services/workflow.py` | Operationally integrated Step 3 modules directly inside the 10-agent LangGraph workflow (`_integrate_step3_outputs()` computes `payment_risk` (B(h)), persists consolidated `WebsiteIntelligence` (C) per URL, and creates `ClassificationRecord` (B(l)) before the `evidence` step snapshots everything). |
| `a388efe` | `backend/app/services/classification.py` | Fixed 2 real substring bugs caught by the 30-case 21-category eval: Tamil `வரி` (tax) inside `டெலிவரி` (delivery) falsely matching `fake_government`, and English `invest\w*` matching `investigation` as `investment_trading_scam`. Accuracy improved **`93.33% → 96.67%`**. |
| `2211cf8` | `backend/tests/step4_multilingual_eval.json` | Expanded synthetic dataset to 30 cases covering all 21 categories, benign controls, and ambiguous cases (EN/TA/Tanglish). |
| `4fb61bc` | `backend/tests/test_step4_e2e.py` | Added multi-website operational E2E test, alert deduplication test, `v2 → v3` migration test, 30-case eval test, and 10-run sustained investigation test. |

---

## 2. Verification Summary

### Automated Regression & API Verification
- **Complete backend test suite (`unittest discover -s tests -q`):** **100 / 100 PASS** in **`16.275 s`** (post final fix `a388efe`).
- **`backend/phase6_verify.py`:** **76 / 76 OpenAPI ops verified** (`73/73` unauthenticated `401` checks, all `37/37` baseline ops exercised end-to-end, `user_version=3`, `7/7` mock-Ollama contracts, tamper rejection, lock enforcement, backup/restore SHA-256 parity).
- **Step 2 & Step 3 functional API tests (`test_step2.py`, `test_step3.py`, `test_step4_e2e.py`):** All **13 Step 2** + **26 Step 3** new operations exercised functionally with authenticated valid requests, invalid inputs (`400`/`422`), RBAC (`403`), duplicates/locks/unverified blocks (`409`), missing IDs (`404`), cancellations, and exports (`JSON`, `PDF`, `DOCX`, `CSV`, `XLSX`). Combined across suites: **76 / 76 OpenAPI operations functionally verified** (not counting `401`/OpenAPI registration).

### Complete End-to-End Operational Chain (`test_full_operational_chain_multiple_websites`)
Verified persisted data flow across: NCRP CSV import (`2` sites in 1 complaint) → indicator extraction → blacklist import/lookup → 10-agent LangGraph workflow (`payment_risk`, `infrastructure_relations`, `2` `WebsiteIntelligence` rows with blacklist & evidence flags, `2` `ClassificationRecord` rows) → self-review denial (`403`) → unverified draft notice block (`409`) → independent reviewer approval with per-flag verdicts → draft Section 79(3)(b) notice exported to valid OOXML `.docx` & `.pdf` → monitoring check, diff alerts, and alert deduplication.

### Website Collection & Real Headless Screenshot Audit
- **SSRF & security controls:** Blocks `file://`, userinfo URLs, private, loopback, link-local, multicast, reserved, CGNAT (`100.64.0.0/10`), documentation nets on initial URL and every redirect hop; blocks downloads and non-text MIME types; enforces `1 MiB` byte cap, timeouts, and `BoundedSemaphore(1)` browser concurrency.
- **Actual headless screenshot test (isolated offline `data:` URI, `TN_BROWSER_ENABLED=1`):**
  - Browser: `C:\Program Files\Google\Chrome\Application\chrome.exe`
  - Status: **`"captured"`**, **`7,264` bytes**, `is_png: true`, `sha256: b80b79218aca14e40f0a380f1a581596f11471c4c858dc487c6846392000002d`, duration **`864.1 ms`**.
  - **Honest limitation:** Headless Chrome/Edge subprocess capture lacks per-request subresource/redirect interception (unlike Playwright or OS egress proxy filtering); external browser collection stays **disabled by default** (`TN_BROWSER_ENABLED=0`).

### 21-Category Multilingual Classification Evaluation (`n=30`, EN/TA/Tanglish)
- **Deterministic 21-category rules (`step4_multilingual_eval.json`):**
  - Overall accuracy: **`29 / 30 = 96.67%`**, **`macro_f1 = 0.9365`**
  - Per-language: **English `20/21` (`95.24%`)**, **Tamil `6/6` (`100.0%`)**, **Tanglish `3/3` (`100.0%`)**
  - Single remaining miss: ID #28 (`"General suspicious online incident requiring investigation"`, labeled `other_cyber_fraud`, predicted `suspicious_undetermined`).

### Final Live Ollama Verification (`tn-cyber-ai:latest`, `1,700.9 MB` → `2,208.7 MB` free RAM)
- **`evaluate_ai.py --live` (`EVAL_RC=0`, `n=6`, cold requests, `keep_alive=0`):**
  - Cold chat latencies: **`5,584–6,968 ms`** (avg **`6,256 ms`**).
  - **6 / 6 valid JSON**, **6 / 6 `ollama` mode**, **0 unsupported identifiers**, **6 / 6 unloaded cleanly** (`ps_after: []`).
  - Deterministic rules: `12/12` indicators, `6/6` category, `9/9` flags (`F1=1.00`), `6/6` concept cue.
  - Accepted live model: `11/12` indicators, **`6/6` category**, `6 TP / 1 FP / 3 FN` flags, `3/6` concept cue (Tamil/Tanglish summaries still miss cues; deterministic rules remain authoritative).
  - Hybrid workflow: `12/12` indicators, `6/6` category.
- **`live_workflow.py` (`LIVE_WF_RC=0`, `7.517 s`):**
  - **10 / 10 agents `completed`**, `context.mode="ollama"`, `inference_ms=6204`, `json_valid=true`, `risk=79`, `artifacts_verified=7`, `unloaded=true`, `ps_after=[]`.

### Database Migrations, Persistence & Recovery
- Verified `v0 → v3`, `v1 → v3`, and `v2 → v3` additive upgrades with online SQLite backup & integrity verification (`test_migration.py`, `test_step4_e2e.py`).
- Verified restart recovery across **all 3 job types**: `recover_interrupted()` (cases), `recover_interrupted_jobs()` (collection jobs), and `recover_interrupted_monitoring()` (monitoring targets).
- Verified SQLite `WAL`, `busy_timeout=5000`, `synchronous=NORMAL`, covering indexes (`0` temp B-trees on correlation, index search on pending complaints).

### Code Quality & Security
- `pip check`: **No broken requirements found.**
- `ruff check --select F,B --ignore B008`: **0 Pyflakes (`F`) errors** across the entire backend; 5 minor `B904` exception-chaining style notices and loop-local `B023` in `evaluate_ai.py`.
- Zero credentials exposed in audit logs or reports; `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` on all responses; CSV/XLSX formula-injection neutralized.

---

## 3. Performance Benchmarks & Stability (`v3`, Isolated Synthetic SQLite DBs)

| Metric | 100 Complaints | 1,000 Complaints | 5,000 Complaints |
|---|---:|---:|---:|
| Total benchmark wall time | ~5 s | ~12 s | **29 s** (Step 1 baseline: 4m 20s) |
| Bulk CSV upload (`upload_ms`) | 16.09 ms | 66.62 ms | **321.43 ms** (baseline: 76,238 ms) |
| Indicator extraction (`extract_ms`) | 259.19 ms | 3,093.01 ms | **20,783.70 ms** (baseline: 148,150 ms) |
| `correlate_ms` / peak alloc | 7.63 ms / 77.7 KB | 33.39 ms / 920.0 KB | **251.44 ms / 4,072.4 KB** (baseline: 2,004 ms / 19,737 KB) |
| `clusters_ms` | 1.75 ms | 8.04 ms | **47.89 ms** (baseline: 6,855 ms) |
| `graph_ms` | 1.38 ms | 7.02 ms | **45.71 ms** (baseline: 373 ms) |
| Investigation workflow (`investigation_ms`) | 82.23 ms | 82.05 ms | **89.90 ms** (baseline: 928 ms) |
| Website collection mock (`website_collect_mock_ms`) | 1.02 ms | 1.09 ms | **1.25 ms** |
| Monitoring 2 checks (`monitoring_2_checks_ms`) | 8.64 ms | 8.87 ms | **10.04 ms** |
| Concurrent 16 reqs / 8 threads | 117.61 ms (p50 52.3 / p95 106.8) | 141.29 ms (p50 55.5 / p95 113.0) | **390.49 ms** (p50 88.4 / p95 302.2, `0` errors) |
| `GET /health` (p50 / p95) | 2.44 / 4.46 ms | 2.05 / 3.63 ms | **3.43 / 5.03 ms** |
| `GET /complaints/` (p50 / p95) | 6.12 / 12.95 ms | 5.38 / 13.81 ms | **8.16 / 16.38 ms** |
| `GET /indicators/` (p50 / p95) | 6.10 / 12.06 ms | 4.94 / 11.50 ms | **11.28 / 26.52 ms** |
| `GET /correlation/shared-indicators` (p50 / p95) | 6.28 / 9.89 ms | 12.55 / 15.85 ms | **74.30 / 85.84 ms** |
| `GET /correlation/clusters` (p50 / p95) | 5.86 / 6.11 ms | 14.90 / 15.61 ms | **116.55 / 256.08 ms** |
| `GET /correlation/graph` (p50 / p95) | 6.08 / 7.63 ms | 13.08 / 87.48 ms | **66.03 / 92.38 ms** |
| `GET /dashboard` (p50 / p95) | 9.79 / 35.12 ms | 6.04 / 27.76 ms | **23.17 / 57.69 ms** |
| `GET /investigations/{uid}/report` (p50 / p95) | 6.55 / 11.99 ms | 4.97 / 7.72 ms | **9.24 / 17.27 ms** |
| `GET /investigations/{uid}/report.pdf` (p50 / p95) | 29.73 / 45.65 ms | 25.69 / 41.03 ms | **38.05 / 57.07 ms** |
| `GET /processing/website-intel` (p50 / p95) | 5.57 / 35.75 ms | 4.64 / 31.20 ms | **8.15 / 51.24 ms** |
| RSS start / end | 155.10 / 176.83 MB | 155.30 / 179.48 MB | 155.77 / 193.05 MB |
| **15-run sustained investigation soak RSS delta** | **+0.05 MB** (`177.18 → 177.23 MB`) | — | 0 stuck jobs |

*Honest note:* Wall-clock timings reflect run-time host thermal/memory conditions (free RAM fluctuated `679 MB–2,849 MB` across Steps 1–4); covering indexes, batched inserts, linear clustering, compiled graph reuse, and `-79.4%` peak correlation memory are structural wins.

---

## 4. Remaining Blockers & Production Limitations

1. **Authorised external inputs not yet supplied:** Real NCRP export sample, live blacklist/RDAP/DNS/ASN/historical DNS feeds, and legally approved Section 79(3)(b) notice templates.
2. **External browser egress interception:** Opt-in headless Chrome/Edge screenshot capture works locally (`864.1 ms` PNG), but full per-request redirect/subresource blocking requires Playwright or OS/proxy egress isolation.
3. **Production governance & infrastructure:** Officer lifecycle CRUD, cryptographic append-only audit chain, TLS/reverse proxy, MFA, standalone monitoring cron daemon, and frontend integration remain out of scope.
4. **Qwen2.5 1.5B Tamil/Tanglish summaries:** Accurate JSON/unloading and `6/6` category on the 6-case live run, but free-text Tamil/Tanglish concept cues remain `3/6`; deterministic rules remain authoritative.
5. **Development DB untouched:** Owner must explicitly run `python migrate.py` when ready to upgrade `backend/tn_cyber.db` from `v1` to `v3` (verified backup created automatically).

---

## 5. Step 4 Verdict

**BACKEND VERIFIED & READY FOR FRONTEND INTEGRATION (Local Hackathon Prototype; Not Production-Accredited).**

All 100/100 automated tests, 76/76 OpenAPI operations, complete multi-website operational workflow, real offline headless Chrome screenshot capture, live 10-agent Ollama execution, and 100/1,000/5,000-complaint benchmarks passed with zero errors and preserved production data.
