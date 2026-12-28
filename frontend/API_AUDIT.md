# Connected audit repository

`GET /api/v1/audit?skip=0&limit=50` requires an administrator bearer session. The backend returns an array sorted by descending event ID. `skip` is a nonnegative offset. `limit` defaults to 50 and accepts 1–200. There is no total, server filter, alternate sort, detail endpoint, or export endpoint.

The response contains `id`, `actor`, `action`, `target`, and `created_at`. The backend has no actor-role, resource-type, outcome, or metadata field. The list shows UTC and IST. SQLite timestamps without timezone information are interpreted as UTC, consistent with the model's UTC clock. The current-page search matches actor, action, or target, and export includes all loaded records on that page even when the search hides some rows. Export uses UTF-8 JSON, keeps source timestamps, and allowlists only those five schema fields. It does not create a server audit entry. Offset pagination may shift when new events are written, and a full page does not guarantee a following page.

Details use an actual record selected from the list, held in memory for the current session. A refresh, direct link in a new tab, or account switch requires selecting the event again. All record values render as text.

The backend records login success and failure, role-based denials, officer creation, access to authenticated mutations and selected reads, investigation starts, evidence actions, review decisions, and `approval_integrity_failure`. Requests without a valid session fail before the role-denial audit branch. A generic access entry records an attempt, so it does not establish that the operation succeeded. Audit has no write/update/delete API, but SQLite storage and host access do not provide tamper resistance or cryptographic immutability.
