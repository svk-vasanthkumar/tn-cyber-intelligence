# TN Cyber Intelligence frontend

Phase 4.3 adds a bilingual officer workspace and prototype navigation around the Phase 4.2 design foundation. Phase 4.5 centralises demonstration records in a versioned browser database and adds asynchronous mock services. See [MOCK_ARCHITECTURE.md](MOCK_ARCHITECTURE.md) and [API_MAPPING.md](API_MAPPING.md).

From this directory, use Node 22.18 or a compatible version and npm.

```powershell
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the workspace](http://127.0.0.1:5173/dashboard). The root sends guests to officer sign-in and authenticated users to their role-specific operational dashboard. See [ADMINISTRATION.md](ADMINISTRATION.md) for officer management, last-admin protection and session invalidation, [AUDIT_LOGS.md](AUDIT_LOGS.md) for append-only audit logs and formula-safe exports, and [SYSTEM_MONITORING.md](SYSTEM_MONITORING.md) for simulated health, browser diagnostics, settings, notifications and help centre. See [OFFICER_REVIEW.md](OFFICER_REVIEW.md) for human-in-the-loop review workflows and [REPORT_GENERATION.md](REPORT_GENERATION.md) for immutable reports, PDF 1.4 and JSON exports. See [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md) for backend-aligned explainable risk scoring and [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md) for Web Crypto SHA-256 digital evidence verification. See [SPECIALIST_INTELLIGENCE.md](SPECIALIST_INTELLIGENCE.md) for website, domain, payment and contextual AI specialist workspaces. See [AGENT_EXECUTION.md](AGENT_EXECUTION.md) for the simulated ten-agent workflow, execution scenarios and live monitor. See [INVESTIGATIONS.md](INVESTIGATIONS.md) for the investigation repository, creation wizard and detail workspace. See [INTELLIGENCE.md](INTELLIGENCE.md) for digital indicators, correlation engine and interactive relationship graph. See [COMPLAINTS.md](COMPLAINTS.md) for complaint management, CSV/XLSX import and preliminary extraction. See [DASHBOARD.md](DASHBOARD.md) for role compositions, IST filter semantics, metrics and charts. See [AUTH_RBAC.md](AUTH_RBAC.md) for demonstration accounts and access rules. See [APP_SHELL.md](APP_SHELL.md) for layout, routes and verification. The [showcase](http://127.0.0.1:5173/design-system) is still available. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for component usage, accessibility, layout and verification.
