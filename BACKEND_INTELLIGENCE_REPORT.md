# Step 2 — Backend Intelligence Collection Report

**Project:** TN Cyber Intelligence  
**Date:** 2026-12-29  
**Branch:** `main` (Step 1 end commit: `4f0b709`)  
**Target Hardware:** Intel Core i5-1135G7, 8 GB RAM (`7,886.3 MB`), Intel Iris Xe, Windows, local Ollama `qwen2.5:1.5b` / `tn-cyber-ai:latest` (`num_gpu=0`, `num_thread=4`)  
**Scope:** Backend only. Zero frontend, UI, README, or deployment script changes. No legal notices, periodic monitoring, or complete weighted risk scoring implemented (deferred to Step 3).  
**External Collection Default:** Disabled (`TN_EXTERNAL_COLLECTION_ENABLED=0`, `TN_BROWSER_ENABLED=0`, `TN_BLACKLIST_FEEDS_ENABLED=0`).  
**Data Isolation:** `backend/tn_cyber.db` and `backend/evidence/` remained untouched (verified read-only: `user_version=1`, `journal_mode=delete`, `integrity=ok`, `complaints=11`, `indicators=24`, `cases=2`, `artifacts=8`, `audit_events=112`).  
**Dependencies:** Zero new dependencies added (reused `httpx`, `Pillow`, `zxing-cpp`, `idna`, `pandas`, `openpyxl`, Python 3.13 stdlib).

---

## 1. Implemented Features & Requirement Mapping

| Req | Official Area | Status | Implementation |
|---|---|---|---|
| **B(a)** | NCRP complaint ingestion | **Implemented** | Configurable alias mapping (`DEFAULT_NCRP_ALIASES` + `TN_NCRP_ALIASES`), merges `Crime Additional Information` and suspect fields into searchable `description`, preserves ALL original columns verbatim in `complaints.source_metadata` JSON, maintains duplicate detection, validation and batched inserts (`upload_service.py`, `models/complaint.py`, `schemas/complaint.py`, `tests/fixtures/ncrp_sample.csv`). |
| **B(b)** | Cyber indicator extraction | **Implemented** | Expanded patterns & normalization for URLs, domains, IPs, emails, phones, Instagram handles, Facebook profiles/pages, Telegram usernames/channels/groups, WhatsApp links/numbers, payment links (`upi://pay`, Paytm, Razorpay, PhonePe, PayPal), UPI VPAs, BTC/ETH candidates, plus `extract_with_provenance()` preserving `source_field`. Combined with existing local LLM grounding that rejects unsupported AI-generated indicators (`utils/patterns.py`, `utils/normalizer.py`, `agents/extraction_agent.py`, `agents/context.py`). |
| **B(c)** | Intelligence correlation | **Implemented** | Persistent indicator statuses (`New`, `Previously Reported`, `Blacklisted`, `Under Monitoring`, `Previously Actioned`, `Whitelisted`, `Benign`), homoglyph/confusable skeleton, TLD variation, and bounded edit-distance (`<=2`) look-alike domain lead detection (`is_proof_of_fraud: false`), historical status/blacklist enrichment (`agents/correlation_agent.py`, `services/blacklist_service.py`, `services/correlation_service.py`). |
| **B(d)** | Controlled website collection | **Implemented** | SSRF-safe, disabled-by-default collector validating URLs and EVERY redirect hop against private, loopback, link-local, multicast, reserved, CGNAT, and documentation IPs; blocks downloads and non-text MIME types; enforces timeouts, 1 MiB byte cap, redirect cap, HTTP concurrency semaphore (`2`), and browser screenshot semaphore (`1`). Classifies `disabled`, `ssrf_blocked`, `invalid_url`, `unavailable`, `login_required`, `private_profile`, `suspended_account`, `access_denied`, `captcha_detected`, `geo_blocked`, `timeout`, `expired_domain`, `dns_failure`, `too_large`, `too_many_redirects`, `download_blocked`. Extracts title, visible text, metadata, forms, login/payment elements, contact details, and inline QR PNGs (`services/collector.py`, `api/collection.py`). |
| **B(e)** | Domain intelligence | **Implemented** | Configurable, disabled-by-default collector for RDAP (registrar, creation/expiry, status, nameservers, abuse contacts), DNS (A/AAAA/NS/MX via injectable provider or stdlib partial A/AAAA), TLS certificate (issuer, validity, SANs, SHA-256), ASN/hosting/CDN hook, and historical DNS/IP hook. Records source, UTC timestamp, availability, and provenance per section; never fabricates unavailable data (`services/domain_intel.py`). |
| **B(f)** | Blacklist intelligence | **Implemented** | Authorised local repository (`blacklist_entries`) with batch idempotent import, reliability, category, reason, source timestamp, previous complaints and actions. Lookup distinguishes `Confirmed Blacklisted`, `Reported`, `Suspected`, `Not Found` (source enabled, no match) vs `Unknown` (external source disabled/unavailable). Includes note that matches never automatically establish fraud (`services/blacklist_service.py`, `api/intelligence.py`). |
| **B(g)** | Payment intelligence | **Implemented** | Extended existing `Payment` agent to inspect optional `site_url`, `html`, and up to 5 QR PNGs. Detects `upi`, `upi_qr`, `bank_transfer`, `imps`, `neft`, `rtgs`, `card`, `net_banking`, `payment_gateway`, `wallet`, `crypto`, `gift_card`, `voucher`, `payment_link`, `international_payment`, gateway domains, beneficiaries (`pn=`), and observable red flags (`gateway_domain_mismatch`, `unrelated_beneficiary`, `multiple_payment_identifiers`, `suspicious_payment_redirect`, `anonymous_transfer_indicator`). Separates `observed_evidence` vs `suspected_findings` vs `unknown` (`agents/payment.py`). |
| **B(m)** | Infrastructure correlation | **Implemented** | Computes and persists `infrastructure_relations` edges with provenance for `shared_ip`, `shared_ns`, `shared_cert`, `historical_domain_ip`, `registration_link`, `redirect_domain`, and `shared_payment`. Every edge carries disclaimer that shared hosting alone does not establish malicious association (`services/correlation_service.py`, `models/intelligence.py`). |
| **B(n)** | Automated evidence preservation | **Implemented** | `preserve_collected_evidence()` stores JSON metadata bundle (original/final URL, timestamp, title, visible text, payment methods/gateways/identifiers, QR metadata, HTML/screenshot SHA-256, source refs), raw HTML, decoded QR PNG bytes, and screenshot bytes via existing `store()` (`4 MiB` cap, SHA-256 digest, deferred BLOBs, approval-lock enforced) (`services/evidence.py`, `api/collection.py`). |

---

## 2. Database Migration (`user_version=2`, Additive Only)

Updated [migrate.py](file:///s:/S-V-K/SVK%20Projects/TN-Cyber-Intelligence/backend/migrate.py) (`VERSION=2`) with verified online backup before upgrading `v0 → v2` or `v1 → v2` (no-op on `v2`, rejects unsupported versions):
- **Additive column:** `complaints.source_metadata` (`JSON`, nullable).
- **New tables** (`backend/app/models/intelligence.py`):
  - `indicator_statuses` (`uq_indicator_status_key`)
  - `blacklist_entries` (`uq_blacklist_indicator_source`, `ix_blacklist_lookup`)
  - `intelligence_cache` (TTL cache with `ix_intel_cache_exp`)
  - `infrastructure_relations` (`uq_infra_relation_edge`, `ix_infra_pivot`)
  - `collection_jobs` (`ix_collection_jobs_status_created`)
- **Additive performance indexes** (from Step 1 audit):
  - `ix_indicators_corr_cover` on `indicators(indicator_type, normalized_value, complaint_id)`
  - `ix_complaints_status_id` on `complaints(status, id)`
  - `ix_complaints_created_at` on `complaints(created_at)`
  - `ix_indicators_created_at` on `indicators(created_at)`
  - `ix_cases_status_review` on `cases(status, review_status)`
  - `ix_agent_runs_status_started` on `agent_runs(status, started_at)`
  - `ix_artifacts_created_at` on `artifacts(created_at)`
- Startup in [main.py](file:///s:/S-V-K/SVK%20Projects/TN-Cyber-Intelligence/backend/main.py) verifies `user_version == 2` and runs both `recover_interrupted(db)` and `recover_interrupted_jobs(db)`.

---

## 3. API Additions (37 Existing Preserved + 13 New = 50 OpenAPI Operations)

All 13 new routes require bearer authentication and follow existing RBAC (`authorize` via `main.py`).

### Intelligence Router (`/api/v1/intelligence`)
- `POST /blacklist/import` — batch upsert authorised blacklist records (admin/investigator)
- `GET /blacklist` — paginated repository listing with type/status/source filters
- `GET /blacklist/lookup` — indicator lookup distinguishing `Not Found` vs `Unknown`
- `PUT /indicators/status` — set persistent intelligence status (admin/investigator/reviewer)
- `GET /indicators/status` — paginated indicator status listing
- `POST /correlation/lookalikes` — TLD, homoglyph & typo look-alike lead detection
- `POST /infrastructure/correlate` — persist B(m) infrastructure edges with provenance
- `GET /infrastructure/relations` — paginated infrastructure relations

### Collection Router (`/api/v1/collection`)
- `POST /website` — controlled URL collection (returns `disabled` by default; preserves B(n) evidence when `case_id` supplied & unlocked)
- `POST /domain` — configurable domain intelligence collection with provenance & TTL cache
- `GET /jobs` — paginated `CollectionJob` list
- `GET /jobs/{job_id}` — job status & result (`404` missing)
- `POST /jobs/{job_id}/cancel` — cancel queued/running job (`404` missing)

---

## 4. Agent & Workflow Integration Changes

- **`ExtractionAgent`** (`extraction_agent.py`): expanded B(b) extraction + `extract_with_provenance()`.
- **`CorrelationAgent`** (`correlation_agent.py`): added `find_lookalikes()` (confusable skeleton, TLD, bounded edit distance).
- **`Payment`** (`payment.py`): extended methods, gateways, beneficiaries, red flags, multi-QR, `site_url`/`html` analysis.
- **`workflow.py`**:
  - Enriches `correlation` step via `enrich_correlations_with_intelligence()`.
  - Passes `site_url` and `html` from supplied snapshots to `analyze_payment()`.
  - Persists `infrastructure_relations` on the main DB thread after `domain` step completes (when ≥2 domains/IPs present), avoiding cross-thread SQLAlchemy `Session` use.

---

## 5. Test Results

| Suite | Result | Details |
|---|---|---|
| Full `unittest discover -s tests -v` | **91 / 91 PASS** (`34.094 s`) | All 79 Step 1 tests + 1 `v1→v2` upgrade test + 11 new Step 2 tests covering B(a)–B(g), B(m), B(n), SSRF, redirects, CAPTCHA, download blocking, QR preservation, cache, recovery, and all 13 new APIs. |
| `backend/phase6_verify.py` | **50 / 50 OpenAPI ops PASS** | `47/47` unauthenticated `401` checks, all `37/37` baseline endpoints verified end-to-end, `user_version=2`, `7/7` mock-Ollama contracts, `12/12` multilingual eval (`F1=1.00`), backup/restore SHA-256 parity. |
| Live Ollama (`evaluate_ai.py --live`) | **PASS** (`EVAL_RC=0`, `6/6` valid JSON, `6/6` unloaded) | Started at `1,606.5 MB` free RAM (`1,935.2 MB` at end). Cold latencies `13.6–18.0 s`. Tamil ID #3 had 1 hallucinated summary indicator and **our `grounded()` validator caught it and safely fell back** (`reason: "ungrounded_indicator"`). Hybrid: `12/12` indicators, `5/6` category, `4/6` concept cue. |
| Live LangGraph (`live_workflow.py`) | **PASS** (`LIVE_WF_RC=0`, `18.325 s`) | **10/10 agents `completed`**, `context.mode="ollama"`, `inference_ms=14859`, `json_valid=true`, `risk=79`, `7` artifacts verified, `unloaded=true`, `ps_after=[]`. |

---

## 6. Performance Benchmarks (5,000 Synthetic Complaints / 20,500 Indicators)

Measured on isolated SQLite DBs (`bench_backend.py`):

| Metric | Step 1 Baseline | Step 1 Post-Fix (`v1`) | Step 2 (`v2` + Indexes) |
|---|---:|---:|---:|
| `journal_mode` | `delete` | `wal` | **`wal`** |
| `EXPLAIN` correlation | `SCAN ix_indicators_indicator_type` + 2 temp B-trees | same + SQL HAVING | **`COVERING INDEX ix_indicators_corr_cover`** (0 temp B-trees) |
| `EXPLAIN` pending complaints | `SCAN complaints` | `SCAN complaints` | **`COVERING INDEX ix_complaints_status_id`** |
| Upload 5,000 rows (`upload_ms`) | 76,238.39 ms | 1,129.03 ms | **1,934.96 ms** (`39.4×` vs baseline; stores `source_metadata` + 2 indexes) |
| Extract all (`extract_all_ms`) | 148,149.91 ms | 50,880.13 ms | **78,313.56 ms** (`1.9×` vs baseline; +B(b) patterns + 2 indicator indexes) |
| `correlate_ms` / peak alloc | 2,003.70 ms / 19,737 KB | 963.87 ms / 4,587 KB | **833.21 ms / 4,587 KB** (`2.4×` faster, `-76.8%` mem) |
| `clusters_ms` / peak alloc | 6,855.34 ms / 19,466 KB | 1,136.05 ms / 4,564 KB | **1,395.44 ms / 4,519 KB** (`4.9×` faster, `-76.8%` mem) |
| `graph_ms` | 372.97 ms | 426.12 ms | **188.94 ms** (`2.0×` faster vs baseline) |
| `investigation_exec_ms` | 928.21 ms | 230.11 ms | **249.17 ms** (`3.7×` faster vs baseline) |
| Concurrent 12 reqs / 8 threads | 1,903.38 ms | 880.46 ms | **839.96 ms** (`2.3×` faster, `0` errors) |
| `api_ms.shared_indicators` | 594.33 ms | 391.92 ms | **276.36 ms** (`2.2×` faster) |
| `api_ms.clusters` | 1,616.31 ms | 432.87 ms | **287.24 ms** (`5.6×` faster) |
| `api_ms.graph` | 402.86 ms | 382.19 ms | **213.53 ms** (`1.9×` faster) |
| `api_ms.complaints_list` / `indicators_list` | 54.85 / 56.55 ms | 53.20 / 50.42 ms | **43.87 / 42.13 ms** |
| DB size | 5,192 KB | 5,184 KB | 8,460 KB |
| RSS start / end | 152.39 / 187.07 MB | 152.33 / 184.89 MB | 153.94 / 188.30 MB |

---

## 7. Security Controls

- All external collection (`website`, `domain`, `browser`, `blacklist feeds`) is **disabled by default**.
- Strict SSRF checks block `file://`, userinfo URLs, private, loopback, link-local, multicast, reserved, CGNAT (`100.64.0.0/10`), and documentation IPs on **initial URL and every redirect hop**.
- Downloads (`Content-Disposition: attachment`) and non-text/HTML content types are rejected; streaming capped at `1 MiB`.
- No form submissions, credentials, payments, or CAPTCHA/login bypasses.
- DNS-rebind caveat noted: `httpx` connects after validation; production deployment should enforce egress firewalling/proxy IP pinning at the OS/network layer.
- Evidence preservation reuses SHA-256 hashing, `4 MiB` cap, deferred BLOBs, audit logging, and approval locking.

---

## 8. Remaining Limitations

- **Headless browser screenshot engine** is intentionally left as a pluggable disabled hook (`screenshot_status="disabled"` / `"browser_unavailable"`) because neither Playwright nor Chromium is installed in `backend/venv` (avoided heavyweight download on 8 GB laptop).
- **External DNS NS/MX, ASN/hosting/CDN, and historical DNS/IP** require authorised provider credentials/endpoints when enabled in production; unavailable fields are explicitly marked `"unavailable"` and never fabricated.
- **Real NCRP export column headers** should be verified against an authorised official sample and mapped via `TN_NCRP_ALIASES` if additional aliases exist.
- **Qwen2.5 1.5B Tamil/Tanglish accuracy** remains experimental (caught 1 hallucinated Tamil summary indicator during live eval); deterministic rules remain authoritative.
- **Deferred to Step 3:** Weighted payment risk scoring, legal notices, periodic monitoring, self-review prohibition, officer lifecycle CRUD, tamper-evident audit chain, and frontend integration.

---

## 9. Individual Commit Hashes (One File = One Commit)

| Commit | File | Summary |
|---|---|---|
| `f1e1b44` | `backend/app/core/config.py` | Step 2 collection/browser/cache settings |
| `4c23c77` | `backend/app/models/intelligence.py` | Additive v2 intelligence models |
| `6efdb3e` | `backend/app/models/complaint.py` | Nullable `source_metadata` JSON column |
| `3138939` | `backend/app/models/__init__.py` | Export v2 intelligence models |
| `1256bfb` | `backend/migrate.py` | Additive `v2` migration + backup + Step 1 indexes |
| `27a6150` | `backend/app/schemas/complaint.py` | Optional `source_metadata` on response schema |
| `37e796d` | `backend/app/services/upload_service.py` | NCRP column alias mapping + preserve originals |
| `eac9e5e` | `backend/app/utils/patterns.py` | Social, messaging & payment link patterns |
| `033a548` | `backend/app/utils/normalizer.py` | Normalize social, messaging & payment links |
| `c6b5261` | `backend/app/agents/extraction_agent.py` | Expanded B(b) extraction + provenance helper |
| `63635d5` | `backend/app/services/blacklist_service.py` | Blacklist repository, status & TTL cache |
| `641f630` | `backend/app/agents/correlation_agent.py` | Homoglyph, TLD & typo look-alike leads |
| `32622d2` | `backend/app/services/collector.py` | Initial collector file creation |
| `7c5555e` | `backend/app/services/collector.py` | Restored SSRF-safe website collector & job helpers |
| `93538c9` | `backend/app/services/domain_intel.py` | Configurable RDAP, DNS, TLS & provenance collector |
| `ee3e31e` | `backend/app/agents/payment.py` | Extended B(g) methods, gateways, beneficiaries, red flags |
| `d60046f` | `backend/app/services/correlation_service.py` | B(m) infra edges & B(c) intelligence enrichment |
| `e9d82b1` | `backend/app/services/evidence.py` | B(n) automated collected-evidence preservation |
| `7194599` | `backend/app/api/intelligence.py` | 8 new intelligence/blacklist/look-alike/infra endpoints |
| `8a96536` | `backend/app/api/collection.py` | 5 new controlled collection & job endpoints |
| `42f4378` | `backend/app/models/intelligence.py` | Rename `ix_collection_jobs_status_created` |
| `ab03488` | `backend/migrate.py` | Match renamed `ix_collection_jobs_status_created` |
| `ba4eb3d` | `backend/main.py` | Register v2 routers, check schema v2, recover jobs |
| `8c63b8a` | `backend/app/services/workflow.py` | Enrich correlation, pass `site_url` to payment, persist infra |
| `7637550` | `backend/tests/test_migration.py` | Test v2 fresh schema and `v1→v2` upgrade |
| `63c1511` | `backend/phase6_verify.py` | Verify 50 OpenAPI ops auth and `user_version=2` |
| `44cf91e` | `backend/tests/fixtures/ncrp_sample.csv` | Synthetic NCRP ingestion fixture |
| `fbfe62e` | `backend/tests/test_step2.py` | Comprehensive B(a)–B(g), B(m), B(n) & 13 API tests |
