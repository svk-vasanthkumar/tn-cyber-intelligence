# Architecture — TN Cyber Intelligence

TN Cyber Intelligence is a local-first cyber patrolling and digital intelligence workspace built for the Tamil Nadu Police Hackathon 2026. It pairs a **FastAPI + SQLite + LangGraph** backend with a **React 19 + TypeScript + Vite** frontend.

## High-Level Layers

```text
React Frontend (frontend/src/)
  ├── Routes & Auth Guards (routes/, store/auth.ts)
  ├── Simplified 11-item Sidebar & Contextual SectionTabs
  ├── Role-specific Dashboard & Guided 7-Stage Workflow
  ├── Connected API Workspaces (complaints, officers, investigations,
  │   intelligence, evidence, reviews, reports, notices, monitoring, admin)
  ├── Shared UI Kit (components/ui/, styles/tokens.css, themes.css)
  ├── Bilingual i18n (EN & TA exact key parity)
  └── HTTP Client & DTO Validators (services/http/)
              │
              ▼  /api/v1 (same-origin Vite proxy or loopback HTTP)
FastAPI Backend (backend/)
  ├── Security & RBAC Middleware (core/security.py, BodyLimit, CORS)
  ├── API Routers (app/api/, agents/*, 81 OpenAPI operations)
  ├── Services (complaints, uploads, indicators, correlation, collector,
  │   domain/payment/website intel, blacklist, notices, monitoring, reports)
  ├── LangGraph Workflow (10 deterministic/hybrid stages)
  └── SQLite Database (schema v3, WAL mode, deferred BLOB evidence)
```

## Authentication, RBAC & Session Model

- Password hashing uses **Argon2id** (`argon2-cffi`).
- Minimum passphrase length is **14 characters** (excluding outer whitespace), max 256.
- Bearer tokens are random URL-safe secrets stored hashed (`SHA-256`) in `officer_sessions`.
- Four officer roles:
  - `administrator`: Full access including officer management, audit logs, risk configuration, and system health.
  - `investigator`: Register/import complaints, extract indicators, start/cancel investigations, upload evidence, draft notices, manage monitoring targets.
  - `reviewer`: Review completed/partial investigations and classifications (independent review enforced — cannot approve own case), view reports, draft notices.
  - `analyst`: Read-only access to complaints, indicators, correlations, intelligence, risk scores, and reports.
- Role changes, deactivation, and password resets automatically revoke active sessions (`officer_sessions`).
- Self-deactivation, self-demotion from administrator, and removal of the last active administrator are rejected with `409 Conflict`.

## Data Integrity & Security Controls

- **Evidence Preservation**: Artifacts are stored in `artifacts` as deferred SQLite BLOBs with SHA-256 digests (`4 MiB` upload cap). Downloads verify integrity and reject tampered records with `409`.
- **Approval Locking**: Once a case is reviewed (`approved` or `returned`), uploading additional evidence is blocked (`409`).
- **Independent Review**: The officer who created an investigation or classification cannot approve it (`403`).
- **Safe Bulk Import**: Single shared parser/validator (`analyze_complaint_upload`) drives both read-only preview (`POST /uploads/complaints/preview`) and actual import (`POST /uploads/complaints`). Oversized fields are rejected explicitly instead of truncated. Original spreadsheet columns are preserved in `source_metadata`.
- **Untrusted Output Handling**: Complaint narratives, URLs, and AI summaries are rendered as plain text and defanged (`hxxps://`, `[.]`). CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).
- **No Silent Mock Fallback**: When `VITE_DATA_MODE=api`, the frontend communicates exclusively with the FastAPI backend and surfaces real connection/auth errors rather than falling back to simulated data.
- **Controlled External Collection**: Outbound HTTP, browser screenshots, and threat feeds default to **OFF** (`0`) and include SSRF/redirect/size/time guards when enabled.

## Frontend Architecture

- **Design Tokens**: Slate navy (`#0F172A`), primary blue (`#2563EB`), accent cyan (`#0891B2`), light surface (`#F8FAFC`), neutral slate (`#64748B`), and high-contrast dark theme equivalents (`--page: #0B1120`, `--surface: #0F172A`, `--muted: #CBD5E1`).
- **Navigation**: 11 primary sidebar destinations filtered by role, with contextual `SectionTabs` exposing secondary pages while preserving all 25+ deep links and routes.
- **Localization**: Full English (`en.json`) and Tamil (`ta.json`) parity (2,861 keys each), Noto Sans & Noto Sans Tamil bundled locally via `@fontsource`.
- **State**: Auth session (`zustand`, memory-only), UI preferences (`localStorage`: theme, language, text size, reduced motion, collapsed sidebar).

## Local AI Design

- Single-process nonblocking lock serializes Ollama calls (`tn-cyber-ai:latest`).
- Prompts receive bounded complaint excerpts (first 1,152 UTF-8 bytes) and constrained candidate indicators.
- Outputs are validated against strict JSON schema and grounding rules; invalid or unavailable responses fall back cleanly to deterministic rule-based summaries.
- Deterministic evidence always drives risk scoring; AI output is labeled preliminary guidance requiring human review.

## Repository Layout

```text
TN-Cyber-Intelligence/
├── README.md
├── Modelfile
├── docs/
│   ├── SETUP.md
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── USER_GUIDE.md
│   ├── TESTING.md
│   ├── REQUIREMENTS.md
│   └── openapi.json
├── sample-data/
├── backend/
│   ├── main.py, migrate.py, bootstrap.py, requirements.txt
│   ├── app/ (agents/, api/, core/, models/, schemas/, services/, utils/)
│   └── tests/ (unittest suite + fixtures)
└── frontend/
    ├── package.json, vite.config.js, tsconfig.json, eslint.config.js
    ├── src/ (app/, assets/, components/, config/, features/, hooks/, i18n/, pages/, routes/, services/, store/, styles/, types/, utils/)
    └── tests/ (Playwright + mock/live API regression suites)
```
