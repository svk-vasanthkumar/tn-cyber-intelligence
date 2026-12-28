# Phase 5.8 integration acceptance

The evidence repository sends JSON to the existing case upload endpoint. The frontend now has implementations for 30 of 37 published operations (81.08%) and all 30 applicable direct integrations. The Phase 5.7 operation inventory applies with the evidence POST moved to direct integration. See [API mapping](API_MAPPING.md) and [upload contract](API_EVIDENCE_UPLOAD.md).

Five standalone analysis endpoints share capabilities with the investigation workflow for website, domain, infrastructure, payment, and contextual analysis. The workflow invokes its own agents and services. The service discovery root and standalone Ollama health endpoint remain backend utilities.

The upload form is part of the authenticated API-mode evidence repository. Open **Evidence** from an investigation or select the investigation in the repository. For a completed or partial case awaiting review, select a benign file, choose its kind, enter a source, confirm, and upload. Check the integrity result and refreshed manifest, then follow the artifact link to download. Successful upload adds an artifact to the case manifest. It does not rerun agents or update risk findings. Backend review integrity validation and dynamically generated reports consume the case evidence manifest.

Run `npm run test:api-administration-live` from `frontend/` to exercise the isolated SQLite, FastAPI, and Vite setup. The suite checks upload with synthetic JSON, persisted audit metadata, exact downloaded bytes, denial of analyst upload, invalid content, and the server lock after approval.

The existing compatibility limits still apply, including officer lifecycle management, case ownership, independent review enforcement, report snapshots and versioning, audit export and tamper resistance, host telemetry, and notifications. See [API mapping](API_MAPPING.md) for the Phase 5.7 register.

## Phase 6 handoff

Run the complete backend suite and verify each published operation. Exercise authorization, negative integrity cases, restart persistence, and the full browser workflow. Evaluate live Ollama and fallback behavior, Tamil and Tanglish context, extraction accuracy, correlation, and risk scoring. Include manual acceptance, Tamil PDF visual checks, and a resource measurement baseline.
