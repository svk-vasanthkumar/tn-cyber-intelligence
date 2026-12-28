# Phase 4.13 explainable risk assessment

Phase 4.13 implements deterministic, explainable provisional risk priority scoring in strict parity with `backend/app/agents/risk.py`. Scores represent **provisional review priority only** — not probability of fraud, criminal guilt, or enforcement decisions.

## Verified backend policy parity (`risk/configuration.ts`)

| Flag code | Dimension(s) | Weight | Source |
|---|---|---:|---|
| `http_only` | `website` | 5 | `website.py` |
| `ip_host` | `website` | 10 | `website.py` |
| `userinfo` | `website` | 20 | `website.py` |
| `punycode` | `website`, `domain` | 8 | `website.py` / `domain.py` |
| `deep_host` | `website`, `domain` | 5 | `website.py` / `domain.py` |
| `encoded` | `website` | 4 | `website.py` |
| `long_url` | `website` | 3 | `website.py` |
| `url_keywords` | `website` | 6 | `website.py` |
| `external_action` | `website` | 15 | `website.py` |
| `meta_refresh` | `website` | 5 | `website.py` |
| `script_redirect_hint` | `website` | 8 | `website.py` |
| `recent_registration` | `domain` | 15 | `domain.py` |
| `advance_fee` | `payment` | 18 | `payment.py` |
| `shared_payment` | `payment` | 25 | `payment.py` / `workflow.py` |
| `invalid_payment_uri` | `payment` | 8 | `payment.py` |
| `shared_indicator` | `correlation` | 15 | `risk.py` (skipped if `shared_payment` already counted) |
| `urgency` | `context` | 8 | `/urgent|immediately|உடனே/i` |
| `credential_request` | `context` | 20 | `/share otp|enter password|கடவுச்சொல்/i` |

**Thresholds**: `0–24` Low · `25–49` Medium · `50–74` High · `75–100` Critical.

## Deduplication, caps & example calculation

- Global `seen` set: each flag key contributes **at most once**.
- `shared_indicator` (`15`) is suppressed when `shared_payment` (`25`) is already counted.
- Per-dimension cap: `min(100, sum)`. Overall cap: `min(100, sum(dimensions))`.
- Unknown observation codes are **never** scored.
- Example (`tests/risk.mjs`): `shared_payment (25)` + `advance_fee (18)` + `urgency (8)` + `credential_request (20)` with correlation present → `shared_indicator` suppressed → final score **`71`** (`high`).

## Routes & historical compatibility

| Route | Component (lazy) | Permission |
|---|---|---|
| `/investigations/risk` | `RiskRepositoryPage` | `read` |
| `/investigations/:investigationId/risk` | `RiskAssessmentPage` | `read` |

Seeded legacy risk assessments (`INV-0`..`INV-9`) keep their original scores and flags unchanged and display a historical notice when `modelVersion` and per-flag provenance are absent. See [OFFICER_REVIEW.md](OFFICER_REVIEW.md) and [REPORT_GENERATION.md](REPORT_GENERATION.md) for Phase 4.14 review and report integration.

## API Mode (Phase 5.5)

- When `VITE_DATA_MODE=api`, `/investigations/risk` and `/investigations/:investigationId/risk` display authoritative persisted backend assessments and `GET /api/v1/complaints/{cid}/risk-history`. See [API_RISK_ASSESSMENT.md](API_RISK_ASSESSMENT.md).
