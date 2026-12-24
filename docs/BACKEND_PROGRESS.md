# Backend delivery tracker

Baseline aac3355 on main, clean and nine ahead of origin. Inspected all backend sources, pins, sample header, SQL schema inventory and OpenAPI. Existing venv is Python 3.13.9. All 18 unittest cases passed. Eleven API paths, five tables. No authentication or migration history. Extraction checks duplicates in memory only. Existing investigation and risk tables require an indicator. Preserve them for legacy users and support zero-indicator complaints separately.

## Implementation and acceptance plan

- [x] Audit models, routers, services, agents, utilities, tests and Git.
- [x] 08 Parse URLs and inert HTML. Test normalization, flags and zero network.
- [x] 09 Validate IDNs and addresses, parse imported DNS/RDAP and hosting fixtures. Check unknown dates.
- [x] 10 Parse passive payments, validate checksums and correlate repeated identifiers.
- [x] 11 Restrict Ollama to loopback, validate responses and test fallback.
- [x] 12 Persist a conditional workflow with isolated failures, logs and review gate. Test routing.
- [x] 13 Score independent observations with versioned weights, coverage and evidence pointers. Test thresholds.
- [x] 14 Store bounded private artifacts and audit verification. Test corruption and path safety.
- [x] 15 Assemble review-aware JSON and PDF. Check rendering.
- [x] 16 Protect old and new routes, bootstrap officers, audit decisions and test role boundaries.
- [x] 17 Aggregate persisted data, filter and paginate review and activity lists.
- [x] 18 Back up before additive SQLite migration. Test reruns, legacy preservation and duplicate protection.
- [x] 19 Run isolated API scenarios including uploads, failures, approval and exports.
- [x] 20 Publish operator guide, diagrams and frontend contract. Review staged files and local commits.

Each module runs focused checks before commit. Full regression uses temporary databases only. No frontend edits, live collection, model downloads or remote Git writes.

## Verification record

- Python 3.13.9, existing Windows venv. Binary wheel compatibility checked before installation. pip check passed. Ruff import and undefined-name checks passed on changed Python files.
- Baseline 18 tests. Final run 51 tests in 7.595 seconds, OK. Three logged agent failures were injected by tests to exercise failure, timeout and retry paths.
- The full in-process API scenario covered ten stages, supplied HTML and DNS, CSV and XLSX, duplicates, revocable bearer sessions, reviewed reports, role restrictions and artifact integrity. A separate Uvicorn lifecycle check started and shut down on an ephemeral loopback port. Swagger and the 37-operation schema were checked.
- Verified the development backup before migration. Preserved 8 complaints and 15 indicators. SQLite integrity check returned ok and version 1. No account was bootstrapped on the development database.
- No real network intelligence or live Ollama inference was tested. QR decoding and PDF rendering were checked with synthetic data. PDF uses escaped non-ASCII text. Deployment and security limits are in BACKEND.md.
- No frontend changes. No remote Git operation was initiated by the assistant. Review tracking state before pushing.

## Phase 3

- [x] Rechecked the 51-test baseline and verified the installed local model.
- [x] Added single-flight inference, bounded input and structured output with fallback diagnostics.
- [x] Evaluated six synthetic multilingual examples sequentially and verified unloading.
- [x] Completed one live ten-agent workflow with seven verified artifacts and officer review.
- [x] Verified shaped Tamil PDF output on this laptop. Added portable fallback tests.
- [x] Passed 63 automated tests. Refreshed OpenAPI and checked development database integrity.

See [verification](BACKEND_VERIFICATION.md), [evaluation](AI_EVALUATION.md) and [setup](AI_SETUP.md). Tamil analysis remains experimental. The earlier verification record describes the baseline.
