# Real FastAPI Specialist Intelligence (Phase 5.5)

Phase 5.5 integrates persisted website, domain, payment, and contextual AI analysis results into `/investigations/:investigationId/intelligence/*` when `VITE_DATA_MODE=api`.

## Reused Backend Operation

- **`GET /api/v1/investigations/{uid}/results`** (integrated in Phase 5.4 — **not** double-counted as a new operation) returns `website[]`, `domain[]`, `payment`, `context`, `complaint`, and `failed_agents`.
- `apiInvestigationResults.getSpecialists(uid)` parses persisted outputs cleanly via `src/services/http/dto/specialists.ts` and `mappers/specialists.ts`.
- Direct stateless `POST /api/v1/analysis/*` endpoints are intentionally not invoked from the browser.

## Safety & Provenance Guarantees

- Suspicious URLs, hosts, nameservers, and UPI handles are rendered **defanged and non-clickable**.
- No untrusted HTML is rendered or executed; no live browser DNS/HTTP/payment checks occur.
- `tls_verified` and `account_verified` remain explicitly `Not verified`.
- Original complaint narratives (English/Tamil/Tanglish) are displayed separately from AI-generated interpretation.
- Contextual AI analysis distinguishes `ollama`, `fallback`, and `unreported` modes. Local Ollama (`127.0.0.1:11434`) remained offline during Phase 5.5 verification; deterministic fallback (`mode="fallback"`, `fallback_reason="disabled"`) was verified end-to-end.
