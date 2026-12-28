# Phase 4.15 Audit Logs & Exports

Phase 4.15 provides the system-wide append-only audit repository (`/admin/audit`), event detail inspection (`/admin/audit/:eventId`), IST date-range filtering, summary breakdowns, and formula-safe CSV / UTF-8 JSON exports.

## Capabilities

- **Summary metrics**: Separately highlights filtered counts against all-time totals across total, success, failed, denied, authentication, investigation, review, and administration activity. Denied actions are explicitly marked as not confirmed security incidents.
- **Filtering & sorting**: Search by event ID, actor name/ID, role, action, resource type/ID, outcome, and summary; filter by actor, role, action, resource type, outcome, and IST date range (`Asia/Kolkata`); sort newest/oldest/action/outcome; paginate at 10, 25, or 50 rows.
- **Event detail**: Displays original IST and ISO UTC timestamps, historical actor identity and role at event time, outcome, summary, and safe deep links when the referenced resource exists. Unavailable historical resources render an honest notice.
- **Append-only policy**: Application services expose no edit or delete actions on audit records, and historical actor names/roles are preserved after officer role changes.

## Exports & Safety

- Filtered records export as **UTF-8 BOM CSV** (`buildAuditCsv`) or **canonical UTF-8 JSON** (`buildAuditJson`) with `synthetic: true`, `timezone: 'Asia/Kolkata'`, and ISO timestamps.
- **Spreadsheet formula injection protection**: Cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'`.
- **Sensitive redaction**: Descriptions matching credential/secret/token/hash/salt patterns are redacted from exports.
- **Hard row cap**: Exports above `5,000` rows fail explicitly with a validation error instead of silently truncating.
- Every authorized export records a safe audit event (`export-csv` or `export-json`) without storing the exported payload.

## Limitations

Browser-stored audit events are synthetic prototype data and **must not** be represented as tamper-proof, immutable legal logs, or certified security audit trails. Server-side immutable logging remains a backend integration responsibility.

## Test Coverage

Covered by `npm run test:audit` (`frontend/tests/audit.mjs`).

## Connected audit repository

API mode shows actual administrator-only event pages, with current-page search, in-session detail, and loaded-page JSON export. See [Connected audit repository](API_AUDIT.md) for the source fields and governance limits.
