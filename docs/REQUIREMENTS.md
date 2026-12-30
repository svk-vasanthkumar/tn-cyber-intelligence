# Requirements Matrix — TN Cyber Intelligence

Classification key:
- **Implemented and runtime verified** — Implemented and verified by automated/live tests in isolated environments.
- **Implemented but externally unverified** — Implemented with security controls and mock/fixture verification; real external feeds/templates remain disabled or pending authorisation.
- **Partial** — Core functionality works with documented quality or platform limitations.

| Clause | Requirement | Status | Evidence & Notes |
|---|---|---|---|
| **B(a)** | NCRP complaint ingestion | Implemented but externally unverified | Configurable NCRP aliases, suspect fields, `source_metadata` preservation, 4-stage CSV/XLSX preview & import, duplicate separation (`database` vs `file`), no silent truncation. Official real NCRP export sample pending. |
| **B(b)** | Cyber indicator extraction | Implemented and runtime verified | URL, domain, IP, email, phone, social handles, payment links, UPI, BTC/ETH extraction with provenance (`F1=1.00` on 12-case multilingual eval). |
| **B(c)** | Intelligence correlation | Implemented and runtime verified | SQL-scoped shared indicator correlation, clustering, graph API, 7 indicator statuses, look-alike leads (`is_proof_of_fraud: false`). |
| **B(d)** | Controlled website collection | Implemented but externally unverified | SSRF-safe HTTP collector with redirect/MIME/size/time caps and QR decoding. External access disabled by default until authorised. |
| **B(e)** | Domain intelligence | Implemented but externally unverified | RDAP, DNS, TLS, ASN/CDN, historical DNS/IP with zero fabrication. External lookups disabled by default. |
| **B(f)** | Blacklist intelligence | Implemented but externally unverified | Local repository, batch import, `Unknown` vs `Not Found` distinction. External feeds disabled by default. |
| **B(g)** | Payment intelligence | Implemented and runtime verified | 15 payment methods, gateways, beneficiaries, multi-QR PNGs, red flags separating observed evidence vs suspected findings. |
| **B(h)** | Weighted payment risk scoring | Implemented and runtime verified | 16 payment red flags, `0–100%`, unknown neutrality, versioned `ScoringConfig`. |
| **B(i)** | Website risk assessment | Implemented and runtime verified | Extended risk profile with red-flag count, applicable criteria, weighted score, and level. |
| **B(j)** | Admin scoring configuration | Implemented and runtime verified | Admin-only versioned scoring configs (`403` non-admin, `409` duplicate tag). |
| **B(k)** | Website & fraud classification | Partial | 21 official categories + runtime extensibility; 30-case deterministic eval `96.67%` (29/30; Tamil 6/6, Tanglish 3/3). Small local LLM (`tn-cyber-ai:latest`) Tamil/Tanglish nuance weaker than deterministic rules. |
| **B(l)** | Human verification | Implemented and runtime verified | Independent review enforced (`403` self-review on investigations and classifications); append-only `ReviewAction` history; enforcement guard. |
| **B(m)** | Infrastructure correlation | Implemented and runtime verified | Shared IP/NS/cert/historical/redirect/payment relations persisted with provenance and non-accusatory disclaimers. |
| **B(n)** | Automated evidence preservation | Implemented and runtime verified | Deferred SQLite BLOBs (`4 MiB` cap), SHA-256 verification, tamper rejection (`409`), post-review lock (`409`). |
| **B(o)** | Draft Section 79(3)(b) notices | Implemented but externally unverified | Verified-only `409` gate, `.docx` and Tamil-aware `.pdf` exports. Sample templates are placeholders requiring approved legal wording. |
| **B(p)** | Periodic monitoring | Implemented but externally unverified | Persistent targets, pagination, anti-overlap, 11 change fields, deduplication, cancellation, restart recovery, CSV/XLSX exports. Disabled by default; no standalone cron daemon. |
| **C** | Consolidated website intelligence | Implemented and runtime verified | All 24 fields, multiple websites per complaint, paginated/filterable UI & CSV/XLSX/JSON exports. |
| **D** | Security & usability foundation | Implemented and runtime verified | Argon2id + 14-char minimum passphrase, SHA-256 bearer sessions, 4-role RBAC across all 81 OpenAPI operations, officer CRUD & session revocation, audit logs, self/last-admin guards, modern slate/blue/cyan EN/TA UI. Production hardening (TLS, MFA, tamper-evident audit sink) remains out of scope for this local MVP. |
