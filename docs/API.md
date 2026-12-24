# React integration contract

Base URL is http://127.0.0.1:8000/api/v1. Use the exact trailing slashes shown. The [OpenAPI snapshot](openapi.json) contains request and response schemas. A running instance serves /openapi.json and /docs. The root path is outside the API prefix.

## Session and client behavior

Send JSON to POST /auth/login with username and password. Use the returned access_token in the Authorization header as Bearer followed by a space and the token. Store it in memory. The response includes expires_at and role. Clear state after POST /auth/logout or a 401. Never log tokens or complaint bodies.

All four roles can read case data. Administrators alone create officers and read the audit feed. Investigators and administrators can submit complaints, perform analysis, start and cancel investigations and append evidence. Reviewers and administrators can record decisions. Analysts have read access. Treat all returned strings as untrusted text. Do not embed submitted HTML or make complaint URLs clickable by default.

- 400 indicates an invalid upload. A successful import can contain invalid rows and duplicates.
- 401 means the session is absent, expired or invalid. 403 indicates a role restriction.
- 404 indicates an unknown record. 409 covers duplicate references, reused request keys with different input, locked reviews and unavailable results.
- 413 indicates a size limit. 422 covers validation errors. Handle a string detail and optional fields array as well as standard FastAPI error lists.
- 429 indicates login throttling. Retry after the one-minute window. A 503 from health means the database is unavailable.

## Demonstration payloads

POST /complaints/ twice, changing the reference to DEMO-B for the second submission. Capture the first numeric id.

```json
{"complaint_ref":"DEMO-A","description":"Urgent share OTP at http://demo.example/login payment demo@ybl","source":"synthetic","category":"Demo"}
```

Run POST /correlation/extract-pending and POST /investigations. Replace 1 with the captured ID. The two fixture arrays are optional. Their URLs and hosts must match the extracted values exactly.

```json
{
  "complaint_id": 1,
  "request_key": "demo-session-001",
  "websites": [
    {"url":"http://demo.example/login","html":"<form action='//other.example'><input type=password></form>"}
  ],
  "domains": [
    {"host":"demo.example","source":"offline exercise","dns":{"A":["192.0.2.1"],"NS":["ns.example"]}}
  ]
}
```

A 202 response includes a string id. Generate a new random request_key per intended run and reuse it only for identical retries. Poll GET /investigations/{uid} every 1–2 seconds while queued or running. Stop on completed, partial, failed or cancelled. Results and reports are available for completed and partial cases. Check failed_agents, priority coverage and unknown fields. Use /agents for step status and elapsed time. Read /results for complaint, indicators, correlation, optional website/domain/payment, context, risk, evidence and report. A missing optional section means the agent was skipped or failed.

Use GET /investigations/{uid}/evidence for metadata. Send an authenticated request for /evidence/{eid}/verify before downloading. Handle /download and /report.pdf as blobs, discard temporary object URLs and treat files as restricted. Uploaded evidence uses kind, source and content_base64. A decision requires POST /investigations/{uid}/review with a comment and approved or returned decision. Populate findings only with officer-verified information.

```json
{"decision":"returned","comment":"Synthetic demonstration requires additional verification."}
```

Read classification and officer_review.decision separately. A completed workflow is still preliminary until an officer records a decision.

## Dashboard data sources

GET /dashboard accepts an inclusive UTC since date in YYYY-MM-DD. It groups each series by its own record timestamp. Complaint categories come from submitted records. GET /dashboard/investigations accepts skip, limit (1–100), order (asc or desc), status, complaint_id and review_queue. Results include total and items. For recent cases use descending order. For the queue set review_queue=true. Use the correlation routes for shared identifiers, clusters and graph nodes and edges. Group filters use min_complaints. Graph limit bounds groups. Complaint and indicator lists support skip and limit. Use authenticated /llm/health for model availability.

## Local context and frontend state

GET /llm/health returns model, available, mode and nullable reason. It does not generate text. POST /llm/analyze accepts a JSON text field. Do not call it again to display an existing case. Use /investigations/{uid}/results under context or /report under automated_suggestions.

| Field | Display rule |
|---|---|
| mode | ollama means a validated live response. fallback means deterministic output. |
| model | Configured or resolved tag. Display as a generating model only when mode is ollama. |
| inference_ms | Client chat duration, including attempted failures when available. Null when no call was timed. |
| fallback_reason | Null on success. Reasons include disabled, invalid_config, model_missing, nonlocal_model, unavailable, busy, timeout, invalid_json, invalid_schema, ungrounded_indicator and truncated_response. |
| input_truncated | The model saw an excerpt. The deterministic extractor uses the original text. |
| json_valid | Nullable model JSON parse status. Schema or grounding failures can still have valid JSON. |
| suggestion | Lowercase summary, category, indicators and flags. Category is phishing, investment, payment, other or unknown. Indicators are nonempty strings up to 300 characters. |
| language_hint | A script hint only. Tanglish cannot be distinguished reliably from English. |

Older records may omit new metadata. Display missing context as unavailable. Never infer successful model use from case completion or health. Fallback by itself does not mark the investigation partial. Treat summaries as untrusted suggestions, keep original observations visible and show officer findings separately.

## Endpoint inventory

The table lists full paths. Public operations are marked explicitly. All others require bearer authentication and the role rules above.

| Method | Path | Operation | Access |
|---|---|---|---|
| GET | `/` | Home | Public |
| POST | `/api/v1/auth/login` | Login | Public |
| POST | `/api/v1/auth/officers` | Create Officer | Bearer |
| POST | `/api/v1/auth/logout` | Logout | Bearer |
| GET | `/api/v1/health` | Health Check | Public |
| POST | `/api/v1/complaints/` | Add Complaint | Bearer |
| GET | `/api/v1/complaints/` | List Complaints | Bearer |
| GET | `/api/v1/complaints/{complaint_id}` | Complaint Details | Bearer |
| POST | `/api/v1/uploads/complaints` | Upload Complaints | Bearer |
| POST | `/api/v1/indicators/extract/{complaint_id}` | Extract Indicators | Bearer |
| GET | `/api/v1/indicators/` | List Indicators | Bearer |
| POST | `/api/v1/correlation/extract-pending` | Extract Pending | Bearer |
| GET | `/api/v1/correlation/shared-indicators` | Shared Indicators | Bearer |
| GET | `/api/v1/correlation/clusters` | Complaint Clusters | Bearer |
| GET | `/api/v1/correlation/graph` | Relationship Graph | Bearer |
| POST | `/api/v1/analysis/website` | Inspect Site | Bearer |
| POST | `/api/v1/analysis/domain` | Analyze Domain | Bearer |
| POST | `/api/v1/analysis/infrastructure` | Relationships | Bearer |
| POST | `/api/v1/analysis/payment` | Analyze Payment | Bearer |
| GET | `/api/v1/llm/health` | Health | Bearer |
| POST | `/api/v1/llm/analyze` | Analyze | Bearer |
| POST | `/api/v1/investigations` | Start | Bearer |
| GET | `/api/v1/investigations/{uid}` | Status | Bearer |
| GET | `/api/v1/investigations/{uid}/agents` | Agents | Bearer |
| GET | `/api/v1/investigations/{uid}/results` | Results | Bearer |
| POST | `/api/v1/investigations/{uid}/cancel` | Cancel | Bearer |
| GET | `/api/v1/complaints/{cid}/risk-history` | History | Bearer |
| GET | `/api/v1/investigations/{uid}/evidence` | Listing | Bearer |
| POST | `/api/v1/investigations/{uid}/evidence` | Upload | Bearer |
| GET | `/api/v1/evidence/{eid}/verify` | Verify | Bearer |
| GET | `/api/v1/evidence/{eid}/download` | Download | Bearer |
| GET | `/api/v1/investigations/{uid}/report` | Report | Bearer |
| GET | `/api/v1/investigations/{uid}/report.pdf` | Document | Bearer |
| POST | `/api/v1/investigations/{uid}/review` | Review | Bearer |
| GET | `/api/v1/audit` | Audit List | Bearer |
| GET | `/api/v1/dashboard` | Dashboard | Bearer |
| GET | `/api/v1/dashboard/investigations` | Recent | Bearer |
