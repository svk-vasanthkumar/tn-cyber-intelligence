# Phase 4.12 specialist intelligence analysis

Phase 4.12 implements frontend-only specialist intelligence analysis for **Website**, **Domain & Infrastructure**, **Payment**, and **Contextual AI** stages backed exclusively by the central versioned LocalStorage mock database (`tnci.mock.database`). No live websites, DNS/WHOIS/RDAP servers, TLS checks, payment systems, blockchain lookups, FastAPI endpoints or Ollama models are contacted.

## Verified backend-to-frontend specialist mapping

Read-only verified against `backend/app/agents/website.py`, `backend/app/agents/domain.py`, `backend/app/agents/payment.py`, and `backend/app/agents/context.py`:

| Agent | Backend schema | Key mirrored fields & flags | Prototype-only extensions |
|---|---|---|---|
| `website` | `SiteResult` | `normalized_url`, `host`, `https`, `tls_verified: null`, `keywords`, `metadata`, `forms`, `flags` (`password_field`, `login`, `payment_form`, `external_action`, `meta_refresh`, `script_redirect_hint`, `ip_host`, `deep_host`, `http_only`, `userinfo`, `punycode`, `encoded`, `long_url`, `url_keywords`), `html_sha256`, `unknown` | Safe `DOMParser` form-field breakdown, target selector, escaped plain-text HTML source view |
| `domain` | `DomainResult` + `relationships()` | `host`, `parent_estimate`, `subdomain`, `age_days`, `nameservers`, `addresses` (classified), `aliases`, `asn`, `hosting`, `flags` (`punycode`, `deep_host`, `recent_registration`), `unknown`, shared infra grouping | Synthetic `MX`/`TXT` fixture display, synthetic TLS metadata block |
| `payment` | `PaymentResult` | `identifiers` (VPA → provider hint), `occurrences`, `keywords`, `uri_count`, `flags` (`invalid_payment_uri`, `repeated_mention`, `advance_fee`, `shared_payment`), `account_verified: null`, `unknown` | Defanged display, indicator-type filter, supporting narrative excerpts |
| `context` | `Context` + `Suggestion` | `mode` (`mock` / `fallback`), `suggestion.summary`, `category`, `flags` (`urgency`, `credential_request`, `advance_fee`), `language_hint`, `fallback_reason`, `input_truncated` | Original-narrative side-by-side comparison, extended non-fallback mock fields (`requestedActions`, `mentionedChannels`, `paymentMechanisms`) |

## Routes

| Route | Component (lazy) | Permission |
|---|---|---|
| `/investigations/:investigationId/intelligence` | `IntelligenceOverviewPage` | `read` |
| `/investigations/:investigationId/intelligence/website` | `WebsiteIntelligencePage` | `read` |
| `/investigations/:investigationId/intelligence/domain` | `DomainIntelligencePage` | `read` |
| `/investigations/:investigationId/intelligence/payment` | `PaymentIntelligencePage` | `read` |
| `/investigations/:investigationId/intelligence/context` | `ContextualAnalysisPage` | `read` |

## Synthetic fixture safety

Located in `src/services/mock/specialists/fixtures.ts`:
- Reserved `*.example` domains only.
- RFC 5737 documentation IPs (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`) and IPv6 documentation prefix `2001:db8::`.
- Includes explicit edge fixtures: missing HTML snapshot (`case-7.example`), missing registration timestamp (`case-6.example`), missing TLS metadata (`case-5.example`), and shared infrastructure (`case-0.example` + `case-4.example` sharing `192.0.2.10`, nameservers and `AS64512`).
- Zero real citizen records, banking handles, or live suspicious URLs.

## Methodologies & safety boundaries

- **Website (`website.ts`)**: Uses `new DOMParser().parseFromString(html, 'text/html')` into an inert document — scripts never execute and remote resources never load. Zero `dangerouslySetInnerHTML`. Source HTML renders strictly as escaped plain text. SHA-256 fixture digests compute via Web Crypto (`digest.ts`) before `transact()`.
- **Domain (`domain.ts`)**: Computes `ageDays` only when `verifiedDate` and a single registration timestamp exist relative to `analyzedAt`. Missing dates stay `null` (`Unavailable`).
- **Payment (`payment.ts`)**: Syntax-only inspection; explicitly states *Payment ownership and transaction activity have not been verified*. Zero payment buttons, scannable QR codes, or external links.
- **Context (`context.ts`)**: Preserves original English, Tamil and Tanglish complaint narratives verbatim. Fallback mode (`ai-unavailable` / `ai-timeout`) omits extended semantic fields (`requestedActions`, `mentionedChannels`, `paymentMechanisms`) to honestly mirror backend `context.py:fallback()`.

## Storage, provenance and historical compatibility

- Stored in optional `Db.specialistResults?: SpecialistResultRecord[]`, deduplicated by `investigationId:agent:runId` inside `transact()` so refresh recovery never duplicates results and cancelled runs never persist late outputs.
- Seeded legacy investigations (`INV-0`..`INV-9`) keep their original findings without retroactive reprocessing; specialist pages display `Historical result unavailable`.
- Every `SpecialistObservation` carries `verificationStatus: 'preliminary_unverified'` and `SourceProvenance` (`synthetic: true`, `runId`, `fixtureId`, `analysisMethod`, `analyzedAt`, `complaintIds`, `indicatorIds`). Provenance metadata is not a legally certified chain of custody.

## Verification

Run from `frontend/` with Vite serving `http://127.0.0.1:5173`:

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:specialists
```

## Phase 4.13 handoff

Risk scoring and digital evidence generation are implemented in Phase 4.13 — see [RISK_ASSESSMENT.md](RISK_ASSESSMENT.md) and [EVIDENCE_MANAGEMENT.md](EVIDENCE_MANAGEMENT.md). Officer review decisions and official report exports remain deferred to Phase 4.14.

## API Mode (Phase 5.5)

- When `VITE_DATA_MODE=api`, `/investigations/:investigationId/intelligence` and its `website`, `domain`, `payment`, and `context` views display persisted results from `GET /api/v1/investigations/{uid}/results` with defanged values and strict offline provenance. See [API_SPECIALIST_INTELLIGENCE.md](API_SPECIALIST_INTELLIGENCE.md).
