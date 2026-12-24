# Operator and architecture guide

## Deployment boundary

Use a single workstation, one Uvicorn worker and synthetic data. Bind only to 127.0.0.1. Use the [PowerShell setup](../README.md) from a private checkout. Never serve the repository directory as static files.

```mermaid
flowchart LR
  Officer --> Swagger
  React[Future React client] --> API
  Swagger --> API[FastAPI + bearer roles]
  API --> Services[Complaint and case services]
  Services --> Graph[LangGraph]
  Graph --> Rules[Offline parsers and scoring]
  Graph -. opt in .-> Local[Loopback Ollama]
  Services --> DB[(Private SQLite)]
  Graph --> DB
  DB --> Reports[JSON and PDF]
  Reports --> Officer
```

## Storage and migration

Stop writers before running `venv\Scripts\python.exe migrate.py`. The default database lives in backend/tn_cyber.db. To isolate a demo, set `$env:TN_DB_PATH = Join-Path $PWD 'demo.db'` **before** migration, bootstrap and startup in the same shell. The parent directory must exist. Keep the file and backups in a private directory with restricted NTFS permissions and disk encryption.

For an existing unversioned file the command first makes a SQLite online backup under its sibling backups directory, verifies integrity, checks known columns, starts an immediate transaction for schema work, adds tables and a unique indicator index, checks foreign keys and sets PRAGMA user_version to 1. No rows are removed. Unexpected shapes, duplicate indicator keys and inconsistent foreign keys require manual remediation. Version 1 reruns are no-ops. A fresh database requires no backup. Preserve a failed database and open a copy of a verified backup under a different TN_DB_PATH for recovery. Never overwrite the original. Add explicit incremental revisions before future schema changes.

```mermaid
erDiagram
  COMPLAINTS ||--o{ INDICATORS : contains
  COMPLAINTS ||--o{ CASES : investigated
  CASES ||--o{ AGENT_RUNS : executes
  CASES ||--o{ PRIORITY_HISTORY : scores
  CASES ||--o{ ARTIFACTS : stores
  CASES ||--o| CASE_REPORTS : summarizes
  CASES ||--o| OFFICER_REVIEWS : receives
  OFFICERS ||--o{ OFFICER_REVIEWS : signs
  OFFICERS ||--o{ OFFICER_SESSIONS : owns
  INDICATORS ||--o{ INVESTIGATIONS : legacy
  INDICATORS ||--o{ RISK_ASSESSMENTS : legacy
  INVESTIGATIONS ||--o{ EVIDENCE : legacy
```

A case represents one workflow execution, including cases with zero indicators. A new request key creates a fresh snapshot and history entry. Legacy indicator-level tables remain intact. Audit events keep actor and target strings, including anonymous attempts. Application timestamps use UTC.

## Agent routing

```mermaid
flowchart TD
  C[Validate complaint] --> I[Extract and normalize]
  I --> L[Find exact shared identifiers]
  L --> W{URLs present?}
  W -->|yes| H[URL and supplied HTML]
  W -->|no| D
  H --> D{Domain or IP?}
  D -->|yes| N[Offline domain records]
  D -->|no| P
  N --> P{Payment indicators or terms?}
  P -->|yes| A[Passive payments]
  P -->|no| X
  A --> X[Local context or deterministic fallback]
  X --> R[Priority]
  R --> E[Evidence snapshot]
  E --> S[Report summary]
  S --> O[Officer review]
```

LangGraph coordinates a per-run state dictionary and conditional queue. Tracing is disabled. SQLAlchemy persists the current result after each step. Input validation or extraction failure ends the run. Optional failures produce partial output with failed_agents. Specialist tasks have an 18-second wait per attempt, one retry for connection errors and no retries on malformed input. Timeouts discard late results without forcibly stopping the thread. SQLite and in-process persistence steps have no hard execution deadline. Cancellation takes effect between stages. At most 50 URLs and 50 hosts are inspected, with limit events in failed_agents. On a crash a queued or running job can remain stale. Cancel it and start another run. There is no durable background worker or automatic resume.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running
  queued --> cancelled
  running --> failed
  running --> cancelled
  running --> completed
  running --> partial
  partial --> pending_review
  completed --> pending_review
  pending_review --> approved
  pending_review --> returned
  returned --> queued : new investigation
```

Review status is a separate field. Approval requires intact collected evidence. Reviewers should inspect missing coverage, linked complaints, original artifacts and model suggestions before deciding. A returned decision locks that snapshot. Create another case for corrections. A reviewed report can show either decision. No decision triggers an external action.

## Configuration and local NLP

The example file is a reference. Set process environment variables in PowerShell before launching the API. The application does not load .env files. Token lifetime defaults to 60 minutes (1–1440). TN_NEW_DOMAIN_DAYS defaults to 30. TN_UPI_HANDLES accepts comma-separated handles. TN_RISK_POLICY accepts a JSON object with thresholds and/or the complete replacement weights map from app/agents/risk.py. Restart after changing configuration.

Ollama is optional. On a workstation with Ollama installed, use a trusted locally stored model with cloud features disabled. In its terminal, run the following if the daemon is not already running.

```powershell
$env:OLLAMA_NO_CLOUD = "1"
$env:OLLAMA_HOST = "127.0.0.1:11434"
ollama serve
```

In the API terminal from backend, select an exact model tag already shown by the first command. Skip enablement if none is installed.

```powershell
ollama list
$env:TN_OLLAMA_MODEL = Read-Host "Installed local model tag"
$env:TN_OLLAMA_PORT = "11434"
$env:TN_OLLAMA_ENABLED = "1"
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Check authenticated GET /api/v1/llm/health. Set TN_OLLAMA_ENABLED to 0 to force fallback. The provider uses a fixed loopback address and no proxy or redirects. It checks local tags and model metadata, rejects cloud markers, sends at most 12,000 characters and requests strict JSON without tools. Chat has a six-second socket timeout and two attempts. No model is downloaded. The local service is a trust boundary. Block outbound traffic at the OS level before processing restricted data. A live model was unavailable during delivery. Fallback returns the first 400 characters, regex indicators, category and language hints. All summaries and flags remain untrusted.

## Interpreting findings

URL normalization in the analysis endpoint omits user information and default ports. TLS remains unknown. Literal addresses, encoding, unusual length, deep hosts, form fields and redirect hints are observations. No remote retrieval interface is enabled. DNS, RDAP, host, ASN and nameserver input is operator-supplied only. Parent estimates use a short suffix list, not a full public suffix database. Registration age requires an explicit operator assertion of a verified date and a single consistent, nonfuture timestamp. Shared infrastructure can reflect ordinary hosting.

Payment handles indicate syntax and a configured suffix only. Unknown providers remain unknown. QR input accepts a single small PNG. Legacy Bitcoin Base58Check is checked. Bech32 and Ethereum matches are candidates only. Account existence, ownership and identity remain unverified. No transactions or network lookups occur.

Scores sum configured points once per distinct flag across dimensions with a cap of 100 per dimension and overall. A repeated payment suppresses the generic shared-identifier points. Context points use deterministic complaint patterns only. For example, a shared payment contributes 25, urgency 8 and a credential request 20, giving 53 (High). Low spans 0–24, Medium 25–49, High 50–74 and Critical 75–100. Missing dimensions are null. Review coverage and missing fields even at zero. The policy hash identifies a configuration. Contributions point into the results JSON. Thresholds are provisional triage values without probability calibration.

## Evidence and security

The artifacts table stores private bytes, case and source, generated UUID, size, UTC collection time and SHA-256. No client paths are resolved. Downloads verify the digest and return a binary attachment. Manifests, downloads, integrity failures, decisions and report exports create audit events. Individual files are limited to 4 MiB. Screenshot format checks inspect signatures only. Treat every download as untrusted. Review locks further additions. JSON retains Tamil text. PDF uses escaped Unicode for characters outside ASCII.

Hashes can detect changed bytes against a trusted digest. A database writer could change both. This does not establish authenticity, lawful acquisition or legal chain of custody. Production needs independent immutable audit storage, signed timestamps, documented acquisition authority, retention controls, legal review and custody transfers.

Passwords use Argon2id. Random 256-bit bearer sessions store only SHA-256 digests and support expiry and logout. Authentication has a per-process 15-attempt per minute IP limit. CORS allows localhost and 127.0.0.1 on port 5173. Request bodies are limited to 6 MiB and complaint uploads to 5 MiB, 5,000 rows and 50 MiB expanded XLSX. Uploads commit valid rows independently. Restrict logs and avoid query strings containing private data. Never render submitted HTML, follow links or execute model output.

Before production add TLS, MFA, officer lifecycle and assignment-based permissions, independent reviewer separation, encrypted managed backups, centralized throttling, tamper-resistant logs, malware-safe file handling and worker isolation. All authenticated roles can read all case records in this MVP. Administrators can also review. Large correlation and graph requests read the local dataset in memory. Future work includes durable workers, stronger provenance, localization, full suffix data, multilingual PDF shaping and validated scoring.

## Synthetic walkthrough

1. Bootstrap a dedicated demo database. In Swagger use POST /api/v1/auth/login with the chosen credentials and authorize the session. Administrators may create separate investigator and reviewer accounts through POST /api/v1/auth/officers.
2. Upload sample-data/complaints.csv through POST /api/v1/uploads/complaints using multipart field file. Run POST /api/v1/correlation/extract-pending. Inspect shared-indicators, clusters and graph. Use actual returned IDs.
3. For a reproducible ten-agent example, create two complaints with different references and the same synthetic description from [the API guide](API.md). Run extract-pending again. Submit the fixture request for the first ID.
4. Poll status, inspect agents, results, risk history and manifest. Verify an artifact and inspect the preliminary report. Check the dashboard review queue.
5. As reviewer, record the demonstration decision. Download the reviewed JSON and PDF, inspect the queue again and log out. Use a fresh request key to rerun. For an automated walkthrough run `venv\Scripts\python.exe -m unittest discover -s tests -p test_api.py -v` from backend.
