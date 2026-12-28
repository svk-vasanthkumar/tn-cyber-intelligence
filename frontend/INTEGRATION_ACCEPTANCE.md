# Phase 5.8 integration acceptance

The evidence repository sends JSON to the existing case upload endpoint. The frontend now has implementations for 30 of 37 published operations (81.08%) and all 30 applicable direct integrations. The Phase 5.7 operation inventory applies with the evidence POST moved to direct integration. See [API mapping](API_MAPPING.md) and [upload contract](API_EVIDENCE_UPLOAD.md).

Five standalone analysis endpoints share capabilities with the investigation workflow for website, domain, infrastructure, payment, and contextual analysis. The workflow invokes its own agents and services. The service discovery root and standalone Ollama health endpoint remain backend utilities.

The upload form is part of the authenticated API-mode evidence repository. Open **Evidence** from an investigation or select the investigation in the repository. For a completed or partial case awaiting review, select a benign file, choose its kind, enter a source, confirm, and upload. Check the integrity result and refreshed manifest, then follow the artifact link to download. Successful upload adds an artifact to the case manifest. It does not rerun agents or update risk findings. Backend review integrity validation and dynamically generated reports consume the case evidence manifest.

Run `npm run test:api-administration-live` from `frontend/` to exercise the isolated SQLite, FastAPI, and Vite setup. The suite checks upload with synthetic JSON, persisted audit metadata, exact downloaded bytes, denial of analyst upload, invalid content, and the server lock after approval.

The existing compatibility limits still apply, including officer lifecycle management, case ownership, independent review enforcement, report snapshots and versioning, audit export and tamper resistance, host telemetry, and notifications. See [API mapping](API_MAPPING.md) for the Phase 5.7 register.

## Route and capability audit

Authenticated roles below use the navigation permission groups. Read includes all four officer roles. Investigate includes administrator and investigator. Review includes administrator and reviewer. Admin means administrator. Connected rows have a corresponding prototype workspace, except where indicated. The shell regression exercises route navigation and access. Individual API suites exercise connected workflows. These checks are supplemented by source inspection of the registered routes and guards.

| Routes | Permission | API classification and service |
| --- | --- | --- |
| `/design-system`, `/connection` | Public | Shared showcase and connection diagnostics, with health where configured |
| `/login`, `/session-expired` | Guest | Connected authentication and shared session-expired view |
| `/`, `/dashboard` | Read | Connected dashboard aggregates and root redirect |
| `/complaints`, `/complaints/new`, `/complaints/import`, `/complaints/:complaintId` | Read for list/detail, investigate for creation and import | Connected complaint and upload services |
| `/complaints/:complaintId/edit` | Investigate | API unsupported, prototype editing |
| `/intelligence/indicators`, `/intelligence/indicators/:indicatorId`, `/intelligence/correlation`, `/intelligence/correlation/:clusterId`, `/intelligence/graph` | Read | Connected indicator and correlation queries |
| `/investigations`, `/investigations/new`, `/investigations/:investigationId`, `/investigations/agents` | Read except investigate for creation and investigator/administrator mutations | Partially connected investigation and agent services, with prototype-only ownership and cluster scoping |
| `/investigations/:investigationId/intelligence` and its `/website`, `/domain`, `/payment`, `/context` children | Read | Connected specialist output from investigation results |
| `/investigations/risk`, `/investigations/:investigationId/risk` | Read | Partially connected complaint risk history and investigation risk |
| `/evidence`, `/evidence/:evidenceId`, `/evidence/integrity` | Read, with investigate and pending-review eligibility for upload | Connected manifest, upload, integrity, and download. Multiple integrity checks use individual calls |
| `/reviews`, `/reviews/:investigationId`, `/reviews/history` | Review | Partially connected queue and decisions. Existing review status is available without revision history |
| `/reports`, `/reports/generate`, `/reports/:reportId` | Read | Partially connected current JSON/PDF, with prototype-only snapshots and versions |
| `/admin/officers`, `/admin/officers/new`, `/admin/permissions` | Admin | Partially connected officer creation with static permission reference |
| `/admin/officers/:officerId`, `/admin/officers/:officerId/edit` | Admin | Prototype-only detail and editing. API mode shows the unavailable-officer operation view |
| `/admin/audit`, `/admin/audit/:eventId` | Admin | Partially connected listing and loaded-event detail, with client-side export of the loaded subset |
| `/admin/system` | Admin | Partially connected health and provider diagnostics |
| `/settings`, `/help`, `/access-denied`, `*` | Authenticated shell | Shared frontend-only preferences, help and error views |
| `/notifications` | Authenticated shell | Prototype notifications, explicitly unavailable in API mode |

Authentication, complaint intake, bulk import, indicators, correlation and dashboard have direct service coverage. Investigation, agents, specialists, risk, evidence, reviews, reports, officer administration, audit and monitoring expose the supported subset described above. Notifications are a prototype capability. The connected API shell uses session guards and role predicates and retains backend enforcement for mutations.

## Compatibility register additions

Future backend changes in the table require approval. Prototype behavior is retained where implemented.

| Area | Prototype and backend difference | API-mode behavior and impact | Future resolution |
| --- | --- | --- | --- |
| Complaint editing, district and language | Prototype editing and richer metadata. Backend accepts only its published intake schema | Intake and read supported. Editing and unsupported metadata stay outside the connected workflow | Versioned update contract and validated district/language fields |
| Investigation ownership and cluster scope | Prototype assignments and cluster investigation options. Backend starts from a complaint | No connected ownership guarantee or cluster-wide investigation | Explicit assignment RBAC and backend cluster scope |
| Explicit skipped agents | Prototype can show planned steps. Backend returns recorded execution | UI renders actual records. Absence does not establish that a step ran | Persist explicit skipped status and reason |
| Review independence, checklist, revisions, rejected decisions | Prototype has richer review UX. Backend stores supported status transitions and checks evidence integrity | UI constraints supplement server behavior. Checklist and revisions are unavailable as durable backend records | Enforce independent review server-side and persist checklist and revision records with governed decisions |
| Report versions and signatures | Prototype supports snapshots. Backend generates current JSON/PDF | Current exports can reflect current manifest. No digital signature or immutable-version guarantee | Persist immutable signed report manifests and version history |
| Global risk and batch verification | Prototype can aggregate data. Backend exposes case/complaint risk and individual artifact verification | Global risk aggregation and atomic batch evidence integrity are unavailable | Add bounded risk index and batch verification endpoint |
| Officer directory, profiles, editing, deactivation, reset and roles | Prototype officer records. Backend creation only | Directory and account lifecycle remain unavailable. No client-managed account fallback | Add audited officer lifecycle APIs with privileged authorization |
| Audit detail, export and tamper resistance | Prototype offers local detail and export. Backend lists audit rows | Detail/export reflect loaded events. Writes are server-side. Cryptographic append-only guarantees are unavailable | Dedicated detail/export APIs and tamper-evident retention |
| Notifications, telemetry, live Ollama | Prototype notifications and diagnostics. Backend provides health and Ollama status | No persisted notification service or host telemetry. Live inference remains unverified in this phase | Add governed services separately and exercise provider verification in Phase 6 |
| Upload lifecycle | Connected upload uses server locking and a pending-review predicate | Completed or partial pending cases accept uploads. Approved cases reject new uploads with 409 | Preserve the contract in future review transitions |

## Phase 6 handoff

Run the complete backend suite and verify each published operation. Exercise authorization, negative integrity cases, restart persistence, and the full browser workflow. Evaluate live Ollama and fallback behavior, Tamil and Tanglish context, extraction accuracy, correlation, and risk scoring. Include manual acceptance, Tamil PDF visual checks, and a resource measurement baseline.

## Verification results

- Recovered frontend aggregate for the application baseline passed 46 of 46 checks with exit code 0. The aggregate includes lint, build, and 44 suites. The upload acceptance assertions extend an existing suite.
- The expanded `npm run test:api-administration-live` passed independently with exit code 0. It checked exact download bytes, the persisted upload audit event, SHA-256 integrity, empty and invalid Base64, unsupported kind, missing or empty source, absent case, unauthenticated, reviewer and analyst denial, the exact 4 MiB limit, the first byte above the limit, approval locking, and JSON/PDF retrieval.
- The same run passed 12 upload axe scans with zero reported violations across 1920, 1440, 1366, 1024, 768, and 390 px in English light and Tamil dark at 115%. It checked page overflow, a long filename and keyboard focus advancing from the file input to the kind selector. The two locales have 2,385 matching keys and matching interpolation placeholders.
- A separate isolated backend run passed 15 tests with exit code 0 in 4.989s. Modules were `tests.test_evidence`, `tests.test_review`, `tests.test_reports`, `tests.test_auth`, `tests.test_dashboard`, `tests.test_workflow`, and the pipeline, uploads, security-errors and cancellation cases in `tests.test_api.System`.
- The normal database SHA-256 is `27DA8F52D41B3C8D8FAB5EC8E34FAB7978DC3304C6FF6B1B3CA33B1EFAAE597F` and the normal evidence directory contains zero files.

## Outstanding verification

| ID | Evidence |
| --- | --- |
| P58-01 | Delayed real upload through Vite. The pending button and confirmation were disabled and repeated submissions dispatched one POST. |
| P58-02 | Browser fixture withheld dispatch and advanced the client clock beyond the timeout. The form showed an uncertain result and refreshed the real manifest. The manifest had no matching artifact and retry required fresh confirmation. |
| P58-03 | An intercepted response was dropped after a real HTTP 201. The refreshed manifest contained the artifact. The UI reported uncertainty and required fresh confirmation. Both uncertainty checks observed one POST each. |
| P58-04 | A fixture 401 redirected the browser to the session-expired page, removed upload controls, and produced no stale success or evidence bytes in web storage. |
| P58-05 | A delayed fixture response was released after real investigator logout and analyst login. The analyst could still open the evidence manifest without the previous file, source, upload control, or result. |
| P58-06 | A real pending case accepted evidence. After the reviewer returned it, upload returned HTTP 409, the artifact list and evidence-added events stayed the same, and the connected upload control was absent. |
| P58-07 | Partial. Real browser checks covered unauthenticated evidence entry, denied officer creation for all three non-admin roles, authorized evidence deep links for those roles, an unknown route, and sign-in after refresh. The broader inventory remains a source audit. Exhaustive direct navigation across every API-mode route and all four roles remains outstanding. |
| P58-08 | Partial. The real browser checked an invalid evidence ID, a missing case query and an unavailable audit detail. Broad invalid-identifier coverage for all parameterized routes remains outstanding. |
| P58-09 | The [37-operation ledger](API_VERIFICATION_LEDGER.md) records classification and distinguishes source, fixture and real runtime evidence. Comprehensive endpoint testing remains in the Phase 6 inventory. |

Phase 5.8 remains open pending the exhaustive route and identifier checks. The changed test suite passed with exit code 0 and is registered as `test:api-administration-live`. The earlier frontend aggregate and backend regression results remain the baseline.
