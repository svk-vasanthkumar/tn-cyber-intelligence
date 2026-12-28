# TN Cyber Intelligence — Demonstration Guide

> **Prototype notice:** All records, accounts, indicators, fixtures, risk scores, evidence digests, reviews, and reports run locally inside browser `LocalStorage` with synthetic data. No FastAPI server, SQLite database, live internet scraping, payment verification, or Ollama inference is performed.

## 1. Startup

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/login`.

## 2. Seeded Demonstration Accounts

All four unmodified seeded accounts share the public demonstration password **`Demo@123`**:

| Username | Display Name | Role | Primary Workspace |
|---|---|---|---|
| `admin_demo` | Demo Aadhira | Administrator | Oversight, Officer Management, Audit, System Status |
| `investigator_demo` | Demo Ilan | Investigator | Complaint Intake, Import, Investigations, Agent Runs |
| `reviewer_demo` | Demo Nila | Reviewer | Independent Review Queue, SHA-256 Checks, Decisions |
| `analyst_demo` | Demo Yazhan | Analyst | Read-Only Intelligence, Graph, Reports |

## 3. Concise 5–7 Minute Demonstration Sequence

1. **Administrator Overview (`admin_demo`, 1 min)**: Sign in → inspect `/dashboard` metrics and IST filters → open `/admin/officers` (show role matrix at `/admin/permissions`) → briefly show `/admin/system` (simulated health, actual browser diagnostics, read-only `tn-cyber-ai` config, 10-agent workflow registry).
2. **Complaint Intake & Correlation (`investigator_demo`, 1.5 min)**: Open `/complaints` → open `/complaints/C-001` (show extracted indicators & defanged values) → open `/intelligence/correlation` (`CLU-0`) → open `/intelligence/graph` (switch between React Flow graph and accessible table).
3. **Ten-Agent Execution & Explainable Risk (`investigator_demo`, 2 min)**: Open `/investigations/INV-11` (queued) → click **Start investigation** → watch live sequential pipeline (`complaint → indicators → correlation → website → domain → payment → context → risk → evidence → report`) on `/investigations/agents` → inspect `/investigations/INV-0/intelligence/website`, `/investigations/INV-0/risk` (18-flag breakdown), and `/evidence/integrity` (real Web Crypto SHA-256).
4. **Independent Review & Versioned Reports (`reviewer_demo`, 1.5 min)**: Switch account → open `/reviews` → open a pending investigation → complete manual checklist + batch SHA-256 verify → show self-review prohibition for owner → open `/reports/INV-0-REP` → show PDF 1.4, JSON, and A4 Print-to-PDF.
5. **Tamil & Dark Mode (30 sec)**: Switch language to **தமிழ்**, set text size to **115%**, and toggle **Dark** theme in the utility bar.

## 4. Technical Walkthrough Additions

- **AI Fallback Simulation**: In `/admin/system` (or `/settings` as admin), switch Scenario to `ai-unavailable` or `ai-timeout`, save, and execute a queued investigation to observe deterministic context fallback.
- **CSV / XLSX Bulk Import**: Open `/complaints/import` as investigator, download sample templates, upload, verify column mapping, duplicate detection, and formula-safe error CSV.
- **Audit Export Safety**: Open `/admin/audit` as admin, apply IST date filters, and export CSV (formula-injection protected) or UTF-8 JSON (sensitive values redacted).
- **Tamper Detection**: Open `/evidence/integrity` to run controlled synthetic tamper demonstration and verify review approval blocks (`409`) on SHA-256 mismatch.
- **Safe Prototype Reset**: Open `/admin/system` → **Reload sample dataset** → **Confirm replacement** to cleanly restore the baseline seed and cancel active simulation timers (display preferences stay preserved).

## 5. Real FastAPI API-Mode Quickstart (Phases 5.1–5.6)

```powershell
# Terminal 1 — Isolated FastAPI backend
$env:TN_DB_PATH = "$env:TEMP\tnci_demo.db"
$env:TN_OLLAMA_ENABLED = "0"   # Set "1" only when local Ollama (tn-cyber-ai) is running
cd backend
.\venv\Scripts\python.exe migrate.py
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend in explicit API mode
cd frontend
$env:VITE_DATA_MODE = "api"
$env:VITE_API_BASE_URL = "/api/v1"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

See [API_AUTHENTICATION.md](API_AUTHENTICATION.md), [API_COMPLAINTS.md](API_COMPLAINTS.md), [API_INTELLIGENCE.md](API_INTELLIGENCE.md), [API_INVESTIGATIONS.md](API_INVESTIGATIONS.md), [API_AGENT_EXECUTION.md](API_AGENT_EXECUTION.md), [API_SPECIALIST_INTELLIGENCE.md](API_SPECIALIST_INTELLIGENCE.md), [API_RISK_ASSESSMENT.md](API_RISK_ASSESSMENT.md), [API_EVIDENCE.md](API_EVIDENCE.md), [API_OFFICER_REVIEW.md](API_OFFICER_REVIEW.md), and [API_REPORTS.md](API_REPORTS.md).

## Phase 5.7 connected demo

From `frontend/`, run `npm.cmd run test:api-administration-live` with Chrome and the backend virtual environment installed. Set `TN_TEST_PYTHON` if the virtual environment is elsewhere. The runner migrates a disposable SQLite database, starts isolated FastAPI and Vite, creates test accounts, verifies the real workflow and role dashboards, and cleans up its own processes and data.

For a manual administration demo, open a PowerShell terminal in `backend/`.

```powershell
$demoDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ("tnci-phase57-demo-" + [guid]::NewGuid().ToString("N"))
[System.IO.Directory]::CreateDirectory($demoDirectory) | Out-Null
$env:TN_DB_PATH = Join-Path $demoDirectory "demo.sqlite3"
$env:TN_OLLAMA_ENABLED = "0"
.\venv\Scripts\python.exe migrate.py
.\venv\Scripts\python.exe bootstrap.py
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8707
```

In a second PowerShell terminal in `frontend/`, start the connected workspace.

```powershell
$env:VITE_DATA_MODE = "api"
$env:VITE_API_BASE_URL = "/api/v1"
$env:VITE_API_PROXY_TARGET = "http://127.0.0.1:8707"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

1. Open [the sign-in page](http://127.0.0.1:5173/login) and sign in with the administrator account just created. Refresh the dashboard and inspect its last-success time.
2. Open Officers, create investigator, reviewer, and analyst demo accounts, then repeat a username to verify duplicate handling. Inspect Permissions and check that an officer profile deep link returns the supported-operation landing page.
3. Open Audit. Find a creation event, open its details, and export the loaded records. Check both time zones and the event's persisted actor/action/target.
4. Open System Status. Check database connectivity, application version, browser request time and the disabled Ollama status.
5. Sign out and sign back in with each demo role. Inspect the available shortcuts and visit `/admin/officers/new` to verify route denial. Sign out again.
6. Stop the two demo servers in their own terminals. The demo database is in the printed or selected `$demoDirectory`. If collecting investigation evidence manually, use an isolated backend checkout because the evidence path follows the backend source directory.
