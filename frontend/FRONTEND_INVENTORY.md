# Frontend Prototype Inventory (Phase 4.16)

Inventory generated directly from `src/routes/index.tsx`, `src/config/navigation.ts`, and `src/services/mock/permissions.ts`.

## Summary Counts

| Category | Actual Count | Notes |
|---|---|---|
| Registered module routes (`navigation.ts`) | **19** | Sidebar/navigation-linked routes |
| Explicit route definitions (`routes/index.tsx`) | **28** | Includes public, dynamic, nested, utility, and `*` fallback |
| Index redirect | **1** | `/` → `/dashboard` |
| **Total route entries** | **47** (+ index redirect) | Static paths placed before dynamic params |
| Feature source files (`src/features/`) | **108** | Lazy-loaded page chunks + supporting components/hooks |
| Reusable layout/UI files (`src/components/`) | **13** | Shared design system & application shell |
| Service & mock files (`src/services/`) | **45** | Typed contracts, mock adapter, engines, fixtures |
| Automated Playwright suites | **20** | 17 existing + `e2e`, `resilience`, `quality` |

## Complete Route Inventory

### Public / Utility Routes
| Path | Component | Permission | Roles | Data Source |
|---|---|---|---|---|
| `/design-system` | `Showcase` (lazy) | Public | All | Static showcase data |
| `/login` | `LoginPage` | Guest-only | Unauthenticated | `authentication.verify` |
| `/session-expired` | `SessionExpiredPage` | Guest-only | Unauthenticated | Session state |
| `/access-denied` | `AccessDeniedPage` | Authenticated | All | Auth store |
| `*` | `NotFoundPage` | Authenticated | All | Fallback |

### Authenticated Core & Intelligence Routes
| Path | Component | Permission | Roles | Primary Actions |
|---|---|---|---|---|
| `/dashboard` | `DashboardPage` | `read` | All 4 (role-specific view) | IST filters, refresh, charts, tables, quick actions |
| `/complaints` | `ComplaintListPage` | `read` | All 4 | Search, filter, sort, paginate |
| `/complaints/new` | `ComplaintCreatePage` | `investigate` | Admin, Investigator | Manual intake, validation |
| `/complaints/import` | `ComplaintImportPage` (lazy) | `investigate` | Admin, Investigator | CSV/XLSX mapping, validation, bulk import, error export |
| `/complaints/:complaintId` | `ComplaintDetailPage` | `read` | All 4 | Inspect narrative, extract indicators |
| `/complaints/:complaintId/edit` | `ComplaintEditPage` | `investigate` | Admin, Investigator | Edit permitted complaint fields |
| `/intelligence/indicators` | `IndicatorListPage` | `read` | All 4 | Search, filter, CSV export, defanged display |
| `/intelligence/indicators/:indicatorId` | `IndicatorDetailPage` | `read` | All 4 | Occurrences, linked complaints/clusters/investigations |
| `/intelligence/correlation` | `CorrelationPage` | `read` | All 4 | Cluster listing, run correlation (`investigate`) |
| `/intelligence/correlation/:clusterId` | `ClusterDetailPage` | `read` | All 4 | Shared indicators, relationship CSV |
| `/intelligence/graph` | `RelationshipGraphPage` (lazy) | `read` | All 4 | Interactive React Flow graph, table alt, JSON export |

### Investigations, Agents, Specialists, Risk & Evidence
| Path | Component | Permission | Roles | Primary Actions |
|---|---|---|---|---|
| `/investigations` | `InvestigationListPage` | `read` | All 4 | Search, filter, sort, paginate |
| `/investigations/new` | `InvestigationCreatePage` | `investigate` | Admin, Investigator | 4-step creation wizard |
| `/investigations/agents` | `AgentMonitorPage` (lazy) | `read` | All 4 | Pipeline, graph, timeline, start/cancel (`investigate`) |
| `/investigations/:investigationId` | `InvestigationDetailPage` | `read` | All 4 | Start, cancel, submit for review, links |
| `/investigations/:investigationId/intelligence` | `IntelligenceOverviewPage` (lazy) | `read` | All 4 | Specialist slot summary |
| `/investigations/:investigationId/intelligence/website` | `WebsiteIntelligencePage` (lazy) | `read` | All 4 | Offline HTML/form analysis & escaped source |
| `/investigations/:investigationId/intelligence/domain` | `DomainIntelligencePage` (lazy) | `read` | All 4 | DNS/RDAP/TLS fixture & shared infra |
| `/investigations/:investigationId/intelligence/payment` | `PaymentIntelligencePage` (lazy) | `read` | All 4 | UPI/crypto candidates & excerpts |
| `/investigations/:investigationId/intelligence/context` | `ContextualAnalysisPage` (lazy) | `read` | All 4 | Multilingual summary & fallback disclosure |
| `/investigations/risk` | `RiskRepositoryPage` (lazy) | `read` | All 4 | Risk distribution, filter, sort |
| `/investigations/:investigationId/risk` | `RiskAssessmentPage` (lazy) | `read` | All 4 | 18-flag breakdown, caps, provenance |
| `/evidence` | `EvidenceListPage` (lazy) | `read` | All 4 | Artifact manifest, filter, paginate |
| `/evidence/integrity` | `EvidenceIntegrityPage` (lazy) | `read` | All 4 | Batch SHA-256 verification & tamper demo |
| `/evidence/:evidenceId` | `EvidenceDetailPage` (lazy) | `read` | All 4 | Digest verify, safe download, preview |

### Review, Reports, Administration & Personal Workspaces
| Path | Component | Permission | Roles | Primary Actions |
|---|---|---|---|---|
| `/reviews` | `ReviewQueuePage` (lazy) | `review` | Admin, Reviewer | Filter eligible pending queue |
| `/reviews/history` | `ReviewHistoryPage` (lazy) | `review` | Admin, Reviewer | Audit trail of review decisions |
| `/reviews/:investigationId` | `ReviewDetailPage` (lazy) | `read` (decide: `review` + non-owner) | All 4 / Independent reviewers | Manual checklist, batch SHA-256, approve/return/reject |
| `/reports` | `ReportListPage` (lazy) | `read` | All 4 | Versioned report repository |
| `/reports/generate` | `ReportGeneratePage` (lazy) | `read` (mutate: `investigate`/`review`) | Admin, Investigator, Reviewer | Generate immutable snapshot |
| `/reports/:reportId` | `ReportPreviewPage` (lazy) | `read` | All 4 | A4 preview, PDF 1.4, JSON, Print-to-PDF |
| `/admin/officers` | `OfficerListPage` (lazy) | `administer` | Admin | Search, filter, status toggle |
| `/admin/officers/new` | `OfficerCreatePage` (lazy) | `administer` | Admin | PBKDF2-SHA256 enrollment |
| `/admin/permissions` | `PermissionsReferencePage` (lazy) | `administer` | Admin | Read-only registry matrix |
| `/admin/officers/:officerId` | `OfficerDetailPage` (lazy) | `administer` | Admin | Profile, role change, password reset, status, history |
| `/admin/officers/:officerId/edit` | `OfficerEditPage` (lazy) | `administer` | Admin | Username & display name update |
| `/admin/audit` | `AuditListPage` (lazy) | `administer` | Admin | Filter, IST range, CSV/JSON export |
| `/admin/audit/:eventId` | `AuditDetailPage` (lazy) | `administer` | Admin | Event metadata & safe resource link |
| `/admin/system` | `SystemStatusPage` (lazy) | `administer` | Admin | Simulated health, diagnostics, AI config, workflow, DB, reset |
| `/settings` | `SettingsPage` | `read` | All 4 (admin sees `PrototypeData`) | Account summary, theme, language, text size, motion |
| `/notifications` | `NotificationsPage` | `read` | All 4 (recipient-scoped) | Search, read/category filter, mark read |
| `/help` | `HelpCentrePage` (lazy) | `read` | All 4 (admin topics gated) | Searchable bilingual accordions |

## Verified Exports Inventory
1. Complaint CSV template (`downloadCsvTemplate`)
2. Complaint XLSX template (`downloadXlsxTemplate`)
3. Bulk import error report CSV (`downloadErrorReport`)
4. Indicator CSV export
5. Cluster relationship CSV export
6. Relationship graph JSON export
7. Evidence artifact Blob download (SHA-256 verified)
8. Report UTF-8 JSON export
9. Report multi-page A4 PDF 1.4 export (ASCII-safe; full Tamil via JSON / Print-to-PDF)
10. Browser A4 `@media print` stylesheet (`report-print.css`)
11. Audit CSV export (UTF-8 BOM, formula-safe, 5,000-row cap)
12. Audit JSON export (UTF-8, sensitive redaction, 5,000-row cap)
