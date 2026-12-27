# Phase 4.5 mock architecture

The frontend uses one mock adapter for asynchronous data access. Import services from src/services/index.ts. The adapter implements the contracts in src/services/contracts/service.ts. Pages depend on those contracts. The provider has one explicit source, mock. A future API provider must be configured explicitly and surface HTTP errors directly. See [API_MAPPING.md](API_MAPPING.md) for the checked backend contract.

## Persistence and reset

The mock database stores a version 1 JSON envelope under tnci.mock.database. The envelope contains configuration and all synthetic records. LocalStorage fits the bounded dataset and allows one atomic replacement. Web Locks serialize reads and writes across tabs where supported. Browsers without Web Locks can race between tabs. Browser storage events and a revision subscription refresh mounted consumers. Appearance, language, text size and accessibility use the existing preference store. The stand-alone design-system table retains component example rows. Phase 4.6 adds tab-scoped session persistence through the auth store. See [AUTH_RBAC.md](AUTH_RBAC.md).

Seed creation runs only when needed. Existing stored records are parsed and checked for shape, unique keys, valid relationships and domain invariants. Invalid JSON, incompatible versions and broken references retain the original stored value. Protected reads and sign-in fail closed when stored identities cannot be verified. Browser storage failures preserve the last committed value and return a typed service error. Corruption recovery requires an explicit browser storage recovery action, as documented in the auth guide. Future schema changes require explicit migrations.

In Settings → Prototype Data, Reset demo data clears business records and restores default mock configuration. It retains the four original demo profiles and eight service definitions. Reload sample dataset replaces all mock records with the original set. Both require explicit confirmation, refresh current consumers and preserve all display preferences. The usage display estimates UTF-16 storage bytes for the local key and payload. Actual browser quota accounting may differ.

## Seed and relationships

| Entity | Records |
|---|---:|
| Officers | 4 |
| Complaints | 40 |
| Canonical indicators | 112 |
| Indicator occurrences | 208 |
| Correlation clusters | 8 |
| Investigations | 12 |
| Agent executions | 103 |
| Findings | 10 |
| Risk assessments | 10 |
| Evidence metadata | 40 |
| Small synthetic evidence payloads | 40 |
| Reviews | 8 |
| Reports | 6 |
| Audit events | 66 before sign-in audit entries |
| Notifications | 15 |
| System service records | 8 |

Eight completed cases and two partial cases have ten recorded stages each. The running case has three stages. The queued case has none. Evidence and reports link to terminal result cases. The seed uses nine categories, eight Tamil Nadu districts and original synthetic English, Tamil and Tanglish narratives. Domains, IPs, phone placeholders and payment handles are synthetic. Narrative text is preserved through interface language changes. Dates are stored as ISO 8601 UTC strings. Future views should use the active locale and Asia/Kolkata where timestamps are displayed. The current dashboard date aggregate uses UTC buckets.

Occurrences link complaints to normalized indicators. Clusters link shared indicators and complaints. Investigation scope references a complaint or a cluster. Each execution references its case. Findings reference supporting evidence from the same case, and priority factors refer to its findings. Reviews link a reviewer to a case. Reviewed reports link the corresponding review. Notifications retain resource IDs and a translated UI label. Audit records keep the historical resource reference after a permitted deletion.

## Services and deterministic simulations

- Complaint services validate, create, read, update and delete unlinked complaints. Description changes are blocked after extraction or case association. Lists support exact field filtering, case-insensitive search, sorting, offsets and bounded page sizes.
- Officer services list profiles, create mock profile records and toggle active status. Authentication verifies only the four agreed prototype accounts using the public demonstration password. No password is stored in normal records. Disabled officers cannot verify. The result contains profile metadata and no bearer credential. Explicit actor references and action permissions allow future UI wiring. They are browser simulations.
- Indicator and correlation services read the seed and derive graph edges. Investigation services create queued records, cancel queued or running cases and surface seeded agent runs and findings. Phase 4.11 adds `workflowDefinition.ts`, `executionHandlers.ts` and `executionCoordinator.ts` for persistent offline ten-agent workflow simulation with deterministic scenarios, fallback metadata and refresh recovery. See [AGENT_EXECUTION.md](AGENT_EXECUTION.md). Phase 4.12 stores structured specialist intelligence outputs (`website`, `domain`, `payment`, `context`) in optional `Db.specialistResults` with provenance and historical compatibility. See [SPECIALIST_INTELLIGENCE.md](SPECIALIST_INTELLIGENCE.md). Phase 4.13 adds backend-aligned risk scoring (`risk/`) and Web Crypto SHA-256 artifact generation (`artifacts/`) persisted atomically during active runs. See [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md) and [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md). Phase 4.14 adds officer review eligibility/decisions (`reviews/`) and immutable versioned report snapshots plus zero-dependency PDF 1.4 export (`reports/`). See [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md).
- Risk, evidence, reviews and reports expose typed records. Priority follows the backend's 25/50/75 cutoffs. A pending eligible case requires another officer for review. Approval checks all linked synthetic content against registered hashes. Evidence verification uses Web Crypto SHA-256 and the UTF-8 byte count. Modified bytes fail integrity checks and cannot be downloaded. This checks the local bytes against local metadata. Auditable evidence provenance and legal custody are outside this phase.
- Dashboard counts and audit activity are derived from stored records. Notification reads, unread counts, marking and filtering share the central store across drawer and page. System entries are simulated.

The default configuration is instant and normal. Presets include 300 ms and 1500 ms, and custom delay accepts integer milliseconds from 0 to 5000. Unavailable and internal failures apply to business requests. Validation and duplicate failures apply to mutations. Permission denial applies to mutations and mock verification. Missing records apply to detail requests. The AI-specific scenarios return contextual fallback metadata. Administrative configuration, database summary and reset bypass simulation after current-session authorization. Success resolves typed payloads or void for command-only operations. There are no HTTP envelopes on the wire. Errors supply status, machine code, translation key, safe summary and optional field or resource details.

The audit service logs mock authentication and business mutations with actor role, action, resource, outcome and a fixed safe description. It avoids copying complaint descriptions, secret values or exceptions into audit descriptions. Storage failures may prevent the related audit write. Browser users can edit records, hashes, roles and logs. These controls provide neither server authentication nor tamper resistance.

## Checks and future work

With Vite on 127.0.0.1:5173, use npm run test:mock for service and settings coverage. npm run test:shell and npm run test:showcase cover the existing application. Web Crypto requires a secure context, including loopback. Large evidence, file uploads, secure credential storage, real authorization, report generation and full workflow execution are deferred. Store large file bytes in the future authorised evidence service or a suitable browser blob store. The mock contains only small synthetic strings.

## Phase 4.15 service modules

- `src/services/mock/officers/` (`validation.ts`, `credentials.ts`, `accountPolicy.ts`): backend-aligned validation, PBKDF2-SHA256 prototype credential derivation, public officer projection stripping hashes/salts, and transacted last-admin/self-protection guards.
- `src/services/mock/audit/` (`filtering.ts`, `serialization.ts`): IST-aware filtering/summaries, 5,000-row cap, sensitive redaction, formula-safe CSV export, and canonical JSON export.
- `src/services/mock/system/diagnostics.ts`: browser capability probes (`LocalStorage`, `Web Crypto`, `Web Locks`, storage estimate) and read-only backend target snapshots.
- `prototype.reset()` calls `cancelAllActiveTimers()` to prevent late execution writes after reset.
