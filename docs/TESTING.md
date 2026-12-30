# Testing & Verification — TN Cyber Intelligence

All automated and browser tests run against **isolated temporary SQLite databases** (or in-memory SQLite) and never touch `backend/tn_cyber.db` or live evidence.

## 1. Backend Regression Suite

Run complete `unittest` discovery from `backend/`:

```powershell
Set-Location backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

Test modules cover:
- Authentication, RBAC, rate limiting, officer lifecycle, self-guard, last-admin guard, session revocation (`test_auth.py`, `test_step1_core.py`).
- Complaint creation, `source_metadata` validation, server-side search (`test_step1_core.py`, `test_step2_search.py`).
- CSV/XLSX bulk upload read-only preview, NCRP aliases, no silent truncation, import parity (`test_step1_core.py`, `test_api.py`, `test_step2.py`).
- Indicator extraction, multilingual handling, correlation, graph, look-alike leads (`test_extraction.py`, `test_correlation.py`, `test_step2.py`).
- Website, domain, payment risk, classification, and local AI validation/fallback (`test_website.py`, `test_domain.py`, `test_payment.py`, `test_risk.py`, `test_context.py`, `test_ai.py`, `test_step3.py`).
- Evidence SHA-256 preservation, tamper blocking (`409`), review approval locks, independent review (`test_evidence.py`, `test_review.py`, `test_reports.py`, `test_workflow.py`, `test_step4_e2e.py`, `test_step4_notices_race.py`).
- Database migrations, concurrency, WAL mode, body limits (`test_migration.py`, `test_audit_fixes.py`).

## 2. Optional Live AI Verification

With Ollama running locally and `tn-cyber-ai:latest` installed:

```powershell
Set-Location backend
$env:TN_OLLAMA_ENABLED = "1"
.\venv\Scripts\python.exe evaluate_ai.py
.\venv\Scripts\python.exe evaluate_ai.py --live
.\venv\Scripts\python.exe live_workflow.py
```

Historical small-sample benchmark (6 synthetic EN/TA/Tanglish cases on i5-1135G7 / 8 GB RAM):
- Cold inference average: **7.63 s** (range 7.14–8.25 s).
- Deterministic extraction micro-F1: **100%** (12/12).
- Hybrid model selection micro-F1: **100%** (12/12 identifiers; 0 unsupported).
- Deterministic 30-case classification eval: **96.67%** (29/30; Tamil 6/6, Tanglish 3/3).
- Note: Small-model Tamil summary nuance remains weaker than deterministic rules — always verify against source text.

## 3. Frontend Checks & Browser Suites

From `frontend/`:

```powershell
npm run lint          # ESLint (0 errors, 0 warnings expected)
npm run build         # TypeScript tsc --noEmit + Vite production build
npm run test:api-complaints
npm run test:api-administration-live
npm run verify:frontend
```

`test:api-administration-live` spins up an isolated migrated FastAPI backend, proxies through Vite, checks all 81 OpenAPI operations, exercises real officer creation, RBAC, evidence upload/tamper/lock, review, report PDF, audit export, and runs WCAG 2.1 AA `axe-core` scans across English and Tamil, light and dark themes, and multiple responsive widths.

## 4. Accessibility & Responsive Matrix

- Standard tested viewports: **390 px, 768 px, 1024 px, 1366 px, 1920 px** (zero horizontal overflow).
- Languages: **English (`en`)** and **Tamil (`ta`)** with exact translation key parity.
- Themes: **Light** and **Dark** verified with `axe-core` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`).
- Keyboard focus, labels, dialogs, tabs, and live status regions verified in browser tests.
