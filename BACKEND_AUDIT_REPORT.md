# Step 1 — Complete Backend Audit, Repair and Performance Optimization Report

**Project:** TN Cyber Intelligence  
**Date:** 2026-12-29  
**Branch:** `main` (starting HEAD: `9330a01`, ending HEAD prior to this report: `f44fa71`)  
**Target Hardware:** Intel Core i5-1135G7, 8 GB RAM (`7,886.3 MB` total physical), Intel Iris Xe, Windows, local Ollama `qwen2.5:1.5b` / `tn-cyber-ai:latest` (CPU-only: `num_gpu=0`, `num_thread=4`)  
**Scope:** Backend only. No frontend, README, deployment scripts, or UI files were modified.  
**Data Isolation:** All tests, verifications, and benchmarks used isolated temporary SQLite databases. Normal database (`backend/tn_cyber.db`) and `backend/evidence/` remained untouched (verified read-only before and after: `user_version=1`, `journal_mode=delete`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).

---

## 1. Existing Functionality

Inspected **every backend Python file** across `backend/`:
- Entry & scripts: `main.py`, `bootstrap.py`, `migrate.py`, `evaluate_ai.py`, `live_workflow.py`, `phase6_verify.py`
- Core: `app/core/config.py`, `app/core/database.py`, `app/core/security.py`
- Models (12 tables across 6 files): `complaint.py`, `evidence.py`, `indicator.py`, `investigation.py`, `risk_assessment.py`, `workflow.py`
- Schemas: `complaint.py`, `correlation.py`, `indicator.py`, `upload.py`
- API routers (37 OpenAPI operations across 35 paths): `artifacts.py`, `complaints.py`, `correlation.py`, `dashboard.py`, `health.py`, `indicators.py`, `investigations.py`, `reports.py`, `review.py`, `uploads.py`, plus routes inside `core/security.py` and `agents/{website,domain,payment,context,risk}.py`
- Agents: `extraction_agent.py`, `correlation_agent.py`, `website.py`, `domain.py`, `payment.py`, `context.py`, `risk.py`
- Services: `complaint_service.py`, `correlation_service.py`, `evidence.py`, `indicator_service.py`, `reports.py`, `upload_service.py`, `workflow.py`
- Utils: `normalizer.py`, `patterns.py`
- Dependencies (`requirements.txt`): 30 pinned packages; `pip check` reported **No broken requirements found.**

The backend provides bearer-authenticated (Argon2id + SHA-256 session tokens) complaint intake & bulk CSV/XLSX import, deterministic indicator extraction (URL, domain, IP, email, phone, UPI, social/messaging links, BTC/ETH candidates), cross-complaint correlation/clustering/graphing, offline website/HTML, RDAP/DNS/infrastructure, and payment/QR inspection, optional loopback-only Ollama context analysis with deterministic fallback, a 10-node conditional LangGraph workflow, versioned risk scoring, SHA-256 evidence artifact storage/verification, officer review with evidence locking, preliminary/reviewed JSON and Tamil-shaped PDF (`/ActualText`) reports, dashboard aggregations, and audit logging.

---

## 2. Confirmed Defects

| ID | Location | Finding | Status |
|---|---|---|---|
| `AUD-01` | `backend/app/services/correlation_service.py` | `get_correlations()` loaded **all** non-null indicator rows into Python memory and filtered unique indicators in Python. `workflow.py:links()` called `get_correlations(db)` with no complaint filter, scanning the entire DB on every investigation. | **Fixed** (`ca9c22e`, `105dc1c`) |
| `AUD-02` | `backend/app/agents/correlation_agent.py` | `build_clusters()` scanned all correlations for every cluster (`O(clusters × correlations × cluster_size)`), reaching **6.86 s** at 5,000 complaints (under `tracemalloc`). | **Fixed** (`ce09b91`) |
| `AUD-03` | `backend/app/core/database.py` | SQLite did not explicitly configure `PRAGMA journal_mode=WAL`, `PRAGMA busy_timeout=5000`, `PRAGMA synchronous=NORMAL`, or explicit `timeout=5.0`. | **Fixed** (`aa7ea70`) |
| `AUD-04` | `backend/app/services/workflow.py` | Timed-out executor futures were never cancelled and hung worker threads could silently exhaust the 4-worker pool. No global limit bounded concurrent investigations. | **Fixed** (`105dc1c`) |
| `AUD-05` | `backend/app/services/workflow.py`, `backend/main.py` | Interrupted `running` investigations left behind after a crash stayed stuck indefinitely with no startup recovery. Cancellation was not re-checked before retry attempt 2. | **Fixed** (`105dc1c`, `b7b4eef`) |
| `AUD-06` | `backend/app/services/workflow.py` | `StateGraph(Cursor)` was constructed and compiled on every investigation (~5.5–7.2 ms compile overhead each time). | **Fixed** (`105dc1c`) |
| `AUD-07` | `backend/app/services/workflow.py` | Payment analysis ignored website HTML snapshots and `payment_form` findings from the website agent, and `advance()` skipped `payment` even when website snapshots contained payment forms or UPI VPAs. | **Fixed** (`105dc1c`) |
| `AUD-08` | `backend/app/services/upload_service.py` | Bulk CSV/XLSX upload executed one `INSERT + COMMIT` per row (5,000 individual fsyncs = **76.2 s** at 5,000 rows). | **Fixed** (`ec5ed98`) |
| `AUD-09` | `backend/app/agents/extraction_agent.py`, `payment.py` | Every `ExtractionAgent.extract()` call invoked full `analyze_payment()` (running BTC/ETH Base58Check checksums, keyword regexes, and `Counter`) just to extract VPAs. `checksum()` also raised unhandled `ValueError` on non-Base58 input. | **Fixed** (`078dc31`, `e5273b7`) |
| `AUD-10` | `backend/app/services/indicator_service.py` | `from sqlalchemy.dialects.sqlite import insert` was inside the per-indicator loop, and indicators were inserted one row at a time. (Initial bulk `executemany` fix hit SQLAlchemy 2.x `IteratorResult` lacking `.rowcount`, caught by tests and fixed immediately via chunked multi-row `.values(chunk)`.) | **Fixed** (`c955161`, `902ae0f`) |
| `AUD-11` | `backend/app/core/security.py`, `backend/main.py` | Login rate-limit `attempts` dict grew unbounded per client IP. `BodyLimit` ran outside `CORSMiddleware` (omitting CORS headers on `413`) and didn't check `Content-Length` upfront. `endpoint.__name__` lacked a safe `getattr` guard. | **Fixed** (`1921f9d`, `b7b4eef`) |
| `AUD-12` | `backend/app/agents/domain.py` | Mixed-case DNS dict keys (e.g., `"a"` and `"A"`) silently overwrote each other. `POST /api/v1/analysis/infrastructure` had no cap on list length. | **Fixed** (`6faf25a`) |
| `AUD-13` | `backend/app/agents/website.py` | Form `action` with explicit default port (`https://example.com:443`) was falsely flagged as `external_action`. | **Fixed** (`535299b`) |
| `AUD-14` | `backend/app/api/artifacts.py`, `backend/app/api/review.py` | `upload()` lacked explicit `db.rollback()` on 422 after the lock `UPDATE`. `review()` kept every artifact's deferred `content` BLOB pinned in SQLAlchemy identity map during integrity verification. | **Fixed** (`03559a0`, `0a1b004`) |

---

## 3. Potential Performance Issues (Not Changed — Preserving Schema Compatibility)

1. **Missing additive SQLite indexes (`user_version=1` preserved):**
   - `EXPLAIN QUERY PLAN` confirms `indicators` correlation grouping uses `SCAN indicators USING INDEX ix_indicators_indicator_type` + `USE TEMP B-TREE FOR GROUP BY` + `USE TEMP B-TREE FOR count(DISTINCT)`. A covering index on `(indicator_type, normalized_value, complaint_id)` would remove temp B-trees.
   - `complaints` pending lookup uses `SCAN complaints`. An index on `(status, id)` would speed `extract-pending`.
   - `complaints.created_at`, `indicators.created_at`, `agent_runs.status`, `agent_runs.started_at`, `artifacts.created_at`, and `cases(status, review_status)` would speed `dashboard` date-filtered aggregations.
   - Deferred to avoid breaking existing `user_version=1` databases or `test_migration.py` before an explicit `user_version=2` migration step.
2. **Audit writes on GET endpoints (`core/security.py`):** `authorize()` commits an `Audit` row on `results`, `complaint_details`, `list_complaints`, `list_indicators`, `shared_indicators`, `relationship_graph`, and `complaint_clusters`. Under SQLite, this turns read calls into write transactions (mitigated by WAL + `busy_timeout=5000`, though still a throughput ceiling under heavy concurrency).
3. **Dashboard live Ollama probe (`api/dashboard.py`):** `GET /api/v1/dashboard` calls `health()` synchronously on every request. When `TN_OLLAMA_ENABLED=1` and Ollama is slow/unreachable, this can block dashboard responses for up to 3–6 s.
4. **Relationship graph full correlation computation:** `get_relationship_graph()` calls `get_correlations()` without a SQL `LIMIT`, then slices `[:limit]`. At 5,000 complaints, `graph_ms` remained ~382–426 ms.
5. **Duplicate validation work on `POST /investigations`:** Fixture validation runs `ExtractionAgent`, `inspect_site`, and `analyze_domain` synchronously before the background workflow re-runs them.
6. **Duplicate regex definitions:** `urgency` and `credential_request` patterns are duplicated verbatim in `app/agents/context.py` and `app/agents/risk.py`.
7. **Legacy unused tables:** `evidence`, `investigations`, and `risk_assessments` models are unused by active routes (preserved for backward compatibility with `migrate.py`).
8. **Duplicate `results` artifact payload:** `services/evidence.py:collect()` persists both individual stage artifacts (`website`, `domain`, `payment`, `risk`) and a combined `results` artifact containing copies of all of them.
9. **Mixed naive/aware datetimes:** `Complaint.created_at` and `Indicator.created_at` use `UTCDate()`, whereas `workflow.py` models use plain `DateTime`.
10. **Ruff style advisories:** `ruff check --select F,B` reported 45 findings (mostly standard FastAPI `B008` `Depends(...)` defaults, two `B904` missing `from` in `domain.py` / `complaint_service.py`, and `B023` loop-variable closures in `evaluate_ai.py`). Zero `F` (Pyflakes) undefined-name or unused-import bugs in `app/`.

---

## 4. Fixes Applied (One File = One Commit)

16 clean local commits on `main` (no push, no history rewrite, no bulk commits):

| Commit | File | Summary |
|---|---|---|
| `aa7ea70` | `backend/app/core/database.py` | Explicit SQLite `WAL`, `busy_timeout=5000`, `synchronous=NORMAL`, `timeout=5.0` |
| `1921f9d` | `backend/app/core/security.py` | Prune stale IP rate-limit buckets, upfront `Content-Length` check, safe endpoint name |
| `078dc31` | `backend/app/agents/payment.py` | Add lightweight `extract_vpas()` and guard `checksum()` against non-Base58 chars |
| `e5273b7` | `backend/app/agents/extraction_agent.py` | Reuse `extract_vpas()` only when `"@"` present instead of full `analyze_payment()` |
| `6faf25a` | `backend/app/agents/domain.py` | Merge DNS key cases (`"a"` + `"A"`) and cap `relationships()` at 100 domains |
| `535299b` | `backend/app/agents/website.py` | Ignore explicit default ports (`:80`/`:443`) in `external_action` comparison |
| `ce09b91` | `backend/app/agents/correlation_agent.py` | Pre-index correlations by `complaint_id` in `build_clusters()` |
| `ca9c22e` | `backend/app/services/correlation_service.py` | SQL `GROUP BY ... HAVING COUNT(DISTINCT complaint_id) >= min_complaints` + `complaint_id` scoping |
| `ec5ed98` | `backend/app/services/upload_service.py` | Chunked duplicate pre-check + batched `db.add_all()` + single commit with IntegrityError fallback |
| `c955161` | `backend/app/services/indicator_service.py` | Module-level `insert` import and batched `on_conflict_do_nothing` |
| `03559a0` | `backend/app/api/artifacts.py` | Explicit `db.rollback()` on 422 after lock `UPDATE` |
| `0a1b004` | `backend/app/api/review.py` | `db.expire(f, ["content"])` after each artifact integrity check |
| `105dc1c` | `backend/app/services/workflow.py` | Compiled LangGraph singleton (`ContextVar`), bounded concurrency semaphore (`TN_MAX_INVESTIGATIONS`, default 2), `future.cancel()` + timed-out worker guard, retry cancellation check, `recover_interrupted()`, scoped `get_correlations(complaint_id=cid)`, fixture blob expiry, website→payment integration |
| `b7b4eef` | `backend/main.py` | Order `CORSMiddleware` outside `BodyLimit` (CORS on 413) + startup `recover_interrupted()` via `Session(engine)` |
| `902ae0f` | `backend/app/services/indicator_service.py` | Switch to chunked multi-row `.values(chunk)` so SQLite returns accurate `.rowcount` |
| `f44fa71` | `backend/tests/test_audit_fixes.py` | 13 focused regression tests covering all Step 1 fixes |

---

## 5. Before / After Benchmarks (Isolated SQLite DBs)

Measured using `bench_backend.py` (synthetic multilingual complaints, 10% clustered into shared groups of 5, ~4.1 indicators/complaint, `TN_OLLAMA_ENABLED=0`, separate subprocess per dataset size).

### 100 Complaints (410 indicators)

| Metric | Before | After | Change |
|---|---:|---:|---:|
| `journal_mode` | `delete` | **`wal`** | Enabled |
| Bulk CSV upload (`upload_ms`) | 1,618.14 ms | **62.44 ms** | **25.9× faster** |
| Extract all indicators (`extract_all_ms`) | 2,889.83 ms | **1,052.67 ms** | **2.7× faster** |
| `get_correlations` (`correlate_ms`) | 66.98 ms | **49.71 ms** | **1.3× faster** |
| `get_correlations` peak Python alloc | 448.2 KB | **80.4 KB** | **-82.1%** |
| `get_clusters` (`clusters_ms`) | 56.48 ms | **23.02 ms** | **2.5× faster** |
| `get_clusters` peak Python alloc | 345.1 KB | **51.3 KB** | **-85.1%** |
| Investigation workflow (`investigation_exec_ms`) | 533.74 ms | **279.55 ms** | **1.9× faster** |
| Concurrent 12 reqs / 8 threads (`total_ms`) | 482.64 ms | **314.85 ms** | **1.5× faster** |
| Concurrent errors | 0 | 0 | Clean |
| `api_ms.clusters` | 50.95 ms | **28.60 ms** | **1.8× faster** |
| `api_ms.graph` | 39.86 ms | **26.38 ms** | **1.5× faster** |
| RSS start / end | 150.03 / 171.12 MB | 150.26 / 170.82 MB | Steady |

### 1,000 Complaints (4,100 indicators)

| Metric | Before | After | Change |
|---|---:|---:|---:|
| `journal_mode` | `delete` | **`wal`** | Enabled |
| Bulk CSV upload (`upload_ms`) | 14,889.24 ms | **274.24 ms** | **54.3× faster** |
| Extract all indicators (`extract_all_ms`) | 31,938.64 ms | **9,873.87 ms** | **3.2× faster** |
| `get_correlations` (`correlate_ms`) | 516.74 ms | **230.88 ms** | **2.2× faster** |
| `get_correlations` peak Python alloc | 4,181.5 KB | **1,009.4 KB** | **-75.9%** |
| `get_clusters` (`clusters_ms`) | 2,183.13 ms | **251.96 ms** | **8.7× faster** |
| `get_clusters` peak Python alloc | 4,032.7 KB | **932.5 KB** | **-76.9%** |
| Investigation workflow (`investigation_exec_ms`) | 610.25 ms | **277.71 ms** | **2.2× faster** |
| Concurrent 12 reqs / 8 threads (`total_ms`) | 958.72 ms | **478.44 ms** | **2.0× faster** |
| Concurrent avg / max latency | 575.51 / 950.29 ms | **222.85 / 442.82 ms** | **2.6× / 2.1× faster** |
| Concurrent errors | 0 | 0 | Clean |
| `api_ms.shared_indicators` | 159.61 ms | **105.38 ms** | **1.5× faster** |
| `api_ms.clusters` | 408.14 ms | **102.69 ms** | **4.0× faster** |
| `api_ms.graph` | 141.37 ms | **86.14 ms** | **1.6× faster** |
| RSS start / end | 151.07 / 174.21 MB | 150.94 / 174.36 MB | Steady |

### 5,000 Complaints (20,500 indicators)

| Metric | Before | After | Change |
|---|---:|---:|---:|
| Total benchmark wall time | 4m 20s | **1m 18s** | **3.3× faster** |
| `journal_mode` / `busy_timeout_ms` | `delete` / 5000 | **`wal`** / 5000 | Enabled |
| DB size | 5,192.0 KB | 5,184.0 KB | Steady |
| Bulk CSV upload (`upload_ms`) | 76,238.39 ms | **1,129.03 ms** | **67.5× faster** |
| Extract all indicators (`extract_all_ms`) | 148,149.91 ms | **50,880.13 ms** | **2.9× faster** |
| `get_correlations` (`correlate_ms`) | 2,003.70 ms | **963.87 ms** | **2.1× faster** |
| `get_correlations` peak Python alloc | 19,737.1 KB | **4,586.7 KB** | **-76.8%** |
| `get_clusters` (`clusters_ms`) | 6,855.34 ms | **1,136.05 ms** | **6.0× faster** |
| `get_clusters` peak Python alloc | 19,466.3 KB | **4,563.9 KB** | **-76.6%** |
| `get_relationship_graph` (`graph_ms`) | 372.97 ms | 426.12 ms | Noise / unchanged (no SQL LIMIT) |
| Investigation workflow (`investigation_exec_ms`) | 928.21 ms | **230.11 ms** | **4.0× faster** |
| Concurrent 12 reqs / 8 threads (`total_ms`) | 1,903.38 ms | **880.46 ms** | **2.2× faster** |
| Concurrent avg / max latency | 1,014.82 / 1,547.74 ms | **288.53 / 736.29 ms** | **3.5× / 2.1× faster** |
| Concurrent errors | 0 | 0 | Clean |
| `api_ms.health` / `login` | 27.92 / 222.74 ms | 22.99 / 227.27 ms | Steady |
| `api_ms.complaints_list` / `indicators_list` | 54.85 / 56.55 ms | 53.20 / 50.42 ms | Steady |
| `api_ms.shared_indicators` | 594.33 ms | **391.92 ms** | **1.5× faster** |
| `api_ms.clusters` | 1,616.31 ms | **432.87 ms** | **3.7× faster** |
| `api_ms.graph` | 402.86 ms | **382.19 ms** | Slightly faster |
| `api_ms.dashboard` | 282.37 ms | **130.46 ms** | **2.2× faster** |
| `api_ms.report_json` / `report_pdf` | 46.10 / 160.34 ms | 27.67 / 169.35 ms | Steady |
| RSS start / end | 152.39 / 187.07 MB | 152.33 / 184.89 MB | Steady |
| `langgraph_compile_avg_ms` (eliminated per run) | 5.74 ms / run | **0 ms** (singleton) | Compiled once |

---

## 6. API Test Results (All 37 OpenAPI Operations)

Ran `backend/phase6_verify.py` (post-fix, isolated temp DB, exit `0`):
- **37 / 37 OpenAPI operations verified** (34 bearer-protected endpoints verified returning `401` unauthenticated; public: `GET /`, `GET /api/v1/health`, `POST /api/v1/auth/login`).
- 4-role RBAC enforced (`administrator`, `investigator`, `reviewer`, `analyst`) including `403` denials, forged/expired/revoked tokens (`401`), duplicate complaint/officer/review/request-key conflicts (`409`), invalid inputs & size limits (`400`, `422`, `413`), missing complaint `risk-history` (`404`) vs existing empty (`200 []`), RFC 5737 `"documentation"` IP classification, evidence 4 MiB boundary, tamper rejection (`intact: false`, download `409`, approve `409`), post-approval & returned case locks (`409`), backup/restore SHA-256 parity, and zero credential exposure in audit/reports.
- Mock-Ollama resilience contracts: **7 / 7 PASS** (`ok`, `down`, `timeout`, `invalid_json`, `invalid_schema`, `hallucinated`, `truncated`).
- Key post-fix `phase6_verify.py` timings: `root` 14.96 ms, `health` 12.86 ms, `login` 210.37 ms, `complaints_list` 24.77 ms, `investigation_ta_total` **395.96 ms** (was 610.91 ms), `report_json` 46.73 ms, `report_pdf` 200.41 ms, `dashboard` 48.41 ms.

---

## 7. Agent & Automated Test Results

- **Unit test suite (`unittest discover -s tests -v`):**
  - Baseline: **66 / 66 PASS** in `22.123 s`
  - Post-fix: **79 / 79 PASS** in `18.964 s` (+13 new audit regression tests)
- **Individual agents verified:**
  - `ExtractionAgent` (10 tests + `extract_vpas` optimization + 12-case multilingual eval F1=1.00)
  - `CorrelationAgent` (8 tests + linear `build_clusters` parity + SQL-scoped `complaint_id` test)
  - `Website` (default port fix + offline SSRF/DNS-free test)
  - `Domain` (RFC 5737/3849 `"documentation"`, DNS case merge, 100-item batch cap)
  - `Payment` (URI/VPA parsing, `extract_vpas`, Base58Check guard, synthetic QR decode, website→payment integration)
  - `Context` (structured JSON, fences, hallucination grounding, busy lock, cloud rejection, timeout/unavailable fallback, EN/TA/Tanglish fixtures)
  - `Risk` (boundaries, deduplication, missing coverage, multilingual context flags, benign controls)
  - `Evidence` (SHA-256 integrity, size limits, expiry)
  - `Reports` (Tamil HarfBuzz shaping, `/ActualText` UTF-16BE spans, portable fallback, nested formatting)
- **Complete 10-agent LangGraph workflow verified:**
  - Mocked/fallback mode: `test_pipeline`, `test_hybrid`, `test_degraded`, `test_workflow` (completed, partial, retry, failed, cancelled-during-retry, interrupted recovery, website→payment integration).
  - Live Ollama mode (`live_workflow.py`): **10 / 10 agents `completed`** (see §8).

---

## 8. Actual Live Ollama Results

- **CLI / Installation:** `ollama` version `0.40.25` installed at `C:\Users\vasan\AppData\Local\Programs\Ollama\ollama.exe`. No daemon was running at start; started scoped `ollama serve` (`OLLAMA_HOST=127.0.0.1:11434`, `OLLAMA_NO_CLOUD=1`, `OLLAMA_NUM_PARALLEL=1`) only for verification and terminated cleanly afterward.
- **Installed Models (no download or recreation required):**
  - `tn-cyber-ai:latest` (`47efa37f57a6`, `986 MB`)
  - `qwen2.5:1.5b` (`65ec06548149`, `986 MB`)
- **Modelfile parity (`ollama show tn-cyber-ai --modelfile`):** Matches root `Modelfile` exactly (`num_ctx 2048`, `num_predict 512`, `num_thread 4`, `temperature 0.1`, base blob `sha256-183715c435899236895da3869489cc30ac241476b4971a20285b1a462818a5b4`).
- **RAM Measurements:** Free physical RAM started at **`1,349.8 MB`** (`1,306.0 MB` after `ollama serve`), stayed above the `900 MB` safety floor throughout (`1,274–1,942 MB`), ended at **`1,943.8 MB`**.
- **`evaluate_ai.py --live` (`EVAL_RC=0`, `n=6`, cold requests, `keep_alive=0`):**

| ID | Lang | Rules ms | Live ms | Mode | JSON Valid | Unloaded | Model Category | Model Flags | Concept Cue |
|---:|---|---:|---:|---|---|---|---|---|---|
| 1 | English | 33.96 | 12,448 | `ollama` | true | true | `phishing` (ok) | `credential_request`, `advance_fee` (1 FP, 1 FN) | yes |
| 2 | English | 1.10 | 13,040 | `ollama` | true | true | `investment` (ok) | `advance_fee`, `credential_request` (1 FP) | yes |
| 3 | Tamil | 1.67 | 11,793 | `ollama` | true | true | `phishing` (ok) | `credential_request` (1 FN; missed 1/2 IDs) | **no** |
| 4 | Tamil | 2.53 | 12,888 | `ollama` | true | true | `unknown` (**miss**) | `credential_request`, `advance_fee` (1 FP) | **no** |
| 5 | Tanglish | 0.57 | 10,248 | `ollama` | true | true | `phishing` (ok) | `credential_request`, `advance_fee` (1 FP, 1 FN) | yes |
| 6 | Tanglish | 0.52 | 10,655 | `ollama` | true | true | `investment` (ok) | `advance_fee` (ok) | **no** |

  - **Aggregate (`n=6`, small synthetic set — NOT general accuracy):**
    - Deterministic rules: Indicators `12/12` (`F1=1.00`), Category `6/6`, Flags `9 TP / 0 FP / 0 FN` (`F1=1.00`), Concept `6/6`.
    - Live `tn-cyber-ai:latest`: Indicators `11/12` (`0` unsupported), Category `5/6`, Flags `6 TP / 4 FP / 3 FN` (`F1=0.632`), Concept `3/6`.
    - Hybrid workflow: Indicators `12/12` (deterministic rules recover the missed Tamil ID).
    - **Honest assessment:** Live structured JSON reliability and automatic unloading are verified (`6/6`, `ps_after=[]`). **Tamil/Tanglish classification and summary fidelity remain experimental/weak** on Qwen2.5 1.5B, so keeping deterministic scoring authoritative and officer review mandatory is essential.
- **`live_workflow.py` (`LIVE_WF_RC=0`, `13.919 s`):**
  - All **10/10 agents `completed`**; `context.mode="ollama"`, `inference_ms=10536`, `json_valid=true`, `fallback_reason=null`, `risk=79` (Critical), `artifacts_verified=7`, `unloaded=true`, `ps_after=[]`.

---

## 9. Security Findings

- **Strong controls verified:** Argon2id password hashing + dummy timing check, opaque 256-bit bearer tokens hashed with SHA-256 in DB, server-side expiry & revocation, 4-role RBAC across all 37 ops, login IP rate limiting (now memory-bounded against unbounded IP growth), `BodyLimit` 6 MiB with upfront `Content-Length` check & CORS parity on `413`, `X-Content-Type-Options: nosniff` on evidence & PDF downloads, `Cache-Control: no-store`, SHA-256 tamper rejection, inert HTML parsing (no outbound fetching/SSRF), loopback-only Ollama with cloud-model rejection & untrusted-output grounding, CSV/XLSX zip-bomb cap (50 MiB expanded).
- **Remaining security limitations:**
  - No separation-of-duties / self-review prohibition (`Case` lacks `created_by`; reviewer/admin can approve their own run).
  - No officer lifecycle CRUD (deactivate/reset/rotate credentials via API).
  - Audit log is mutable in SQLite (no cryptographic hash chain or external append-only sink).
  - Single-process in-memory login rate limiter (resets on restart).
  - No TLS termination, reverse-proxy hardening, MFA, or malware scanning on uploaded files.
  - All authenticated roles can read all case records (no assignment-based scoping).

---

## 10. Remaining Hackathon Requirements (`B(a)–B(p)`, `C`, `D`)

> **Transparency note:** The official Tamil Nadu Police Hackathon 2026 problem statement text defining the exact wording of clauses `B(a)–B(p)`, `C`, and `D` is **not present in this repository** (checked all `docs/`, `frontend/*.md`, `README.md`, and git history). Clause-by-clause mapping to exact official text is therefore marked **unverified** unless directly confirmed in source code; below is the honest status of every backend capability present in the codebase.

| Capability Area | Status | Evidence in Source Code |
|---|---|---|
| Complaint intake (manual + CSV/XLSX bulk upload) | **Implemented** | `api/complaints.py`, `api/uploads.py`, `services/upload_service.py` |
| Multilingual indicator extraction (URL, domain, IP, email, phone, UPI, crypto, social/messaging) | **Implemented** | `agents/extraction_agent.py`, `utils/patterns.py`, `utils/normalizer.py` |
| Cross-complaint correlation, clustering & graph API | **Implemented** | `agents/correlation_agent.py`, `services/correlation_service.py`, `api/correlation.py` |
| Offline website / HTML phishing inspection | **Implemented** (fixture-only) | `agents/website.py` (no live crawling/TLS/screenshots by design) |
| Offline domain / RDAP / DNS / shared infrastructure analysis | **Implemented** (fixture-only) | `agents/domain.py` (no live WHOIS/RDAP/DNS lookups) |
| Passive payment / UPI / QR / crypto checksum analysis | **Implemented** | `agents/payment.py` (now incorporates website snapshot findings) |
| Local AI context analysis (Ollama Qwen2.5 1.5B, EN/TA/Tanglish) | **Partial** | `agents/context.py` — live JSON/unloading works; Tamil/Tanglish summaries & flags remain experimental |
| Multi-agent LangGraph orchestration | **Implemented** | `services/workflow.py` (10 agents, singleton graph, bounded concurrency, recovery) |
| Explainable versioned risk scoring & history | **Implemented** | `agents/risk.py` (provisional heuristic weights; no ML calibration) |
| Evidence artifact storage & SHA-256 verification | **Implemented** | `services/evidence.py`, `api/artifacts.py` (SQLite BLOBs; no legal chain-of-custody) |
| JSON & Tamil-shaped PDF investigation reports | **Implemented** | `services/reports.py`, `api/reports.py` (no digital signatures) |
| Human-in-the-loop officer review & RBAC | **Partial** | `api/review.py`, `core/security.py` (no self-review ban, no `rejected` state, no checklist persistence) |
| Dashboard metrics & audit feed | **Implemented** | `api/dashboard.py`, `api/review.py` |
| Live external crawling / headless browser capture / real WHOIS/DNS/SSL/threat-intel enrichment | **Missing** | Intentionally disabled / fixture-only in current MVP |
| Official `B(a)–B(p)`, `C`, `D` exact clause text verification | **Unverified** | Official problem statement document not present in repository |

---

## 11. Remaining Blockers

1. **Official Hackathon clause mapping:** Supply the exact `B(a)–B(p)`, `C`, and `D` text before implementing remaining features in Step 2 so each clause is verified accurately.
2. **Low host RAM headroom:** On this 8 GB machine, available RAM fluctuates between `700 MB` and `1,944 MB` depending on host apps; live Ollama inference requires keeping free RAM ≥ `900 MB` (prefer ≥ `2 GB`).
3. **Tamil/Tanglish LLM quality:** Qwen2.5 1.5B still misses Tamil cues/categories in 2/2 Tamil fixtures. Deterministic rules must remain authoritative.
4. **Additive DB indexes (`user_version=2`):** Needed before scaling far beyond 5,000 complaints / 20,500 indicators.
5. **Production readiness gaps:** No self-review ban, officer lifecycle CRUD, tamper-evident audit chain, TLS, or durable job queue.

---

## 12. Backend Readiness Verdict

**Verdict: READY FOR STEP 2 FEATURE WORK (Local Hackathon Prototype) — NOT Production-Accredited.**

- All 14 confirmed backend audit defects (`AUD-01` through `AUD-14`) were fixed with **16 single-file commits**, zero breaking API changes, and **zero touched frontend/README/UI/deployment files**.
- All **79/79 unit tests**, **37/37 OpenAPI checks (`phase6_verify.py`)**, **live 10-agent LangGraph workflow (`live_workflow.py`)**, and **live 6-case multilingual Ollama evaluation (`evaluate_ai.py --live`)** passed with `tn-cyber-ai:latest` unloading cleanly.
- At **5,000 complaints / 20,500 indicators**, bulk CSV upload improved **67.5×** (`76.2 s → 1.1 s`), extraction **2.9×** (`148.1 s → 50.9 s`), clustering **6.0×** (`6.9 s → 1.1 s`), correlation peak memory **-76.8%** (`19.7 MB → 4.6 MB`), investigation runtime **4.0×** (`928 ms → 230 ms`), and concurrent 8-thread latency **2.2×** (`1,903 ms → 880 ms`) with explicit SQLite WAL + `busy_timeout=5000`.
- `backend/tn_cyber.db` and `backend/evidence/` remain untouched and intact.
