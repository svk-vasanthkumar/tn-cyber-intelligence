# Backend delivery tracker

Baseline aac3355 on main, clean and nine ahead of origin. Inspected all backend sources, pins, sample header, SQL schema inventory and OpenAPI. Existing venv is Python 3.13.9. All 18 unittest cases passed. Eleven API paths, five tables. No authentication or migration history. Extraction checks duplicates in memory only. Existing investigation and risk tables require an indicator. Preserve them for legacy users and support zero-indicator complaints separately.

## Implementation and acceptance plan

- [x] Audit models, routers, services, agents, utilities, tests and Git.
- [x] 08 Parse URLs and inert HTML. Test normalization, flags and zero network.
- [x] 09 Validate IDNs and addresses, parse imported DNS/RDAP and hosting fixtures. Check unknown dates.
- [x] 10 Parse passive payments, validate checksums and correlate repeated identifiers.
- [ ] 11 Restrict Ollama to loopback, validate responses and test fallback.
- [ ] 12 Persist a conditional workflow with isolated failures, logs and review gate. Test routing.
- [ ] 13 Score independent observations with versioned weights, coverage and evidence pointers. Test thresholds.
- [ ] 14 Store bounded private artifacts and audit verification. Test corruption and path safety.
- [ ] 15 Assemble review-aware JSON and PDF. Check rendering.
- [ ] 16 Protect old and new routes, bootstrap officers, audit decisions and test role boundaries.
- [ ] 17 Aggregate persisted data, filter and paginate review and activity lists.
- [ ] 18 Back up before additive SQLite migration. Test reruns, legacy preservation and duplicate protection.
- [ ] 19 Run isolated API scenarios including uploads, failures, approval and exports.
- [ ] 20 Publish operator guide, diagrams and frontend contract. Review staged files and local commits.

Each module runs focused checks before commit. Full regression uses temporary databases only. No frontend edits, live collection, model downloads or remote Git writes.
