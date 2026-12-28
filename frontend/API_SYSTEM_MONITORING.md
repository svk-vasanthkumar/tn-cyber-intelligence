# Connected system monitoring

`/admin/system` is an administrator workspace route. It reuses public `GET /api/v1/health` for service status, application version and database connectivity. The backend checks SQLite with `SELECT 1` and returns `503` on database failure. The browser records the successful check time and measures request round-trip time, including the network and proxy. These fields are displayed with the frontend data mode.

The Ollama card uses the authenticated dashboard summary's `ollama` fields. The backend reports its configured model, provider check result, mode, and reason. An unavailable summary leaves the status unreported. The browser does not contact Ollama directly. The standalone `GET /api/v1/llm/health` remains outside Phase 5.7 because its provider information is already available on the summary.

No connected endpoint supplies host CPU, RAM, disk, database size, process uptime, worker counts, or model memory. Prototype system diagnostics remain available in mock mode. Live Ollama inference is outside this phase.
