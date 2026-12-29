# TN Cyber Intelligence — Final Backend API Contract (76 OpenAPI Operations)

**Base URL:** `http://127.0.0.1:8000` (API prefix `/api/v1`)  
**Schema Version:** SQLite `PRAGMA user_version = 3` (run `python migrate.py` before startup)  
**Authentication:** Bearer token from `POST /api/v1/auth/login` (`Authorization: Bearer <access_token>`). Store tokens in memory only.  
**Roles:** `administrator`, `investigator`, `reviewer`, `analyst`.  
**Security Headers:** Every response sets `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Downloads include `Content-Disposition: attachment`.  
**Body Limits:** `BodyLimit` rejects requests > `6 MiB` (`413`, CORS headers preserved). Complaint uploads limited to `5 MiB` / `5,000` rows / `50 MiB` expanded XLSX. Evidence artifacts limited to `4 MiB`.

## Standard Error Responses

| Status | Meaning | Shape |
|---|---|---|
| `400` | Invalid upload / malformed `Content-Length` | `{"detail": "..."}` |
| `401` | Missing, forged, expired, or revoked token / bad login | `{"detail": "..."}` |
| `403` | Role denied or self-review forbidden (`Independent reviewer required`) | `{"detail": "..."}` |
| `404` | Record not found | `{"detail": "..."}` |
| `409` | Duplicate ref/key, locked evidence, unverified notice block, already ended job | `{"detail": "..."}` |
| `413` | Payload or uploaded file exceeds size limit | `{"detail": "..."}` |
| `422` | Validation error (`RequestValidationError` or domain error) | `{"detail": "Invalid request", "fields": [...]}` or `{"detail": "..."}` |
| `429` | Login rate limit (`15 / 60 s` per client IP) | `{"detail": "Try again later"}` |
| `503` | Database unavailable on `/api/v1/health` | `{"detail": "Database unavailable"}` |

## Background Job States

- **Investigations (`/api/v1/investigations`):** `queued` → `running` → `completed` | `partial` | `failed` | `cancelled`. Poll `GET /investigations/{uid}` every 1–2s.
- **Collection Jobs (`/api/v1/collection/jobs`):** `queued` → `running` → `completed` | `failed` | `cancelled`.
- **Monitoring Targets (`/api/v1/monitoring/targets`):** `idle` | `running` | `collected` | `partial` | `disabled` | `busy` | `cancelled` | `interrupted` | `error`.

## Complete Operation Ledger (76 Operations)

### System & Auth (5 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `GET` | `/` | Public | — | `{status, project, version, documentation}` |
| `GET` | `/api/v1/health` | Public | — | `{status, project, version, database}` (`503` DB down) |
| `POST` | `/api/v1/auth/login` | Public | `{username, password}` | `SessionInfo` (`access_token, token_type, expires_at, role`) |
| `POST` | `/api/v1/auth/officers` | `administrator` | `{username, password(14+), role}` | `201 {username, role}` (`409` dup) |
| `POST` | `/api/v1/auth/logout` | Any auth | — | `{revoked: true}` |

### Complaints, Uploads & Indicators (6 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `POST` | `/api/v1/complaints/` | `admin, investigator` | `ComplaintCreate` | `201 ComplaintResponse` (includes optional `source_metadata`) |
| `GET` | `/api/v1/complaints/` | Any auth | `skip=0, limit=1..100` | `ComplaintListResponse` (`{total, items}`) |
| `GET` | `/api/v1/complaints/{complaint_id}` | Any auth | path `int` | `ComplaintResponse` (`404` missing) |
| `POST` | `/api/v1/uploads/complaints` | `admin, investigator` | multipart `file` (CSV/XLSX) | `UploadResponse` (supports NCRP aliases + preserves originals) |
| `POST` | `/api/v1/indicators/extract/{complaint_id}` | `admin, investigator` | path `int` | `ExtractionResponse` (`404` missing) |
| `GET` | `/api/v1/indicators/` | Any auth | `skip, limit, indicator_type?, complaint_id?` | `IndicatorListResponse` |

### Correlation & Offline Analysis (8 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `POST` | `/api/v1/correlation/extract-pending` | `admin, investigator` | `limit=1..500` | `BulkExtractionResponse` |
| `GET` | `/api/v1/correlation/shared-indicators` | Any auth | `min_complaints>=2, indicator_type?` | `CorrelationResponse` |
| `GET` | `/api/v1/correlation/clusters` | Any auth | `min_complaints>=2` | `ClusterResponse` |
| `GET` | `/api/v1/correlation/graph` | Any auth | `min_complaints>=2, limit=1..500` | `GraphResponse` |
| `POST` | `/api/v1/analysis/website` | `admin, investigator` | `Website {url, html?}` | `SiteResult` (inert HTML parser) |
| `POST` | `/api/v1/analysis/domain` | `admin, investigator` | `Domain` | `DomainResult` (RFC 5737/3849 `"documentation"`) |
| `POST` | `/api/v1/analysis/infrastructure` | `admin, investigator` | `list[Domain]` (max `100`) | `dict[pivot, list[host]]` |
| `POST` | `/api/v1/analysis/payment` | `admin, investigator` | `Payment {text, qr_png?, site_url?, html?, qr_images?}` | `PaymentResult` (methods, gateways, beneficiaries, red flags) |

### Local AI, Investigations, Risk, Evidence, Reports, Review & Dashboard (18 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `GET` | `/api/v1/llm/health` | Any auth | — | `Health {model, available, mode, reason?}` |
| `POST` | `/api/v1/llm/analyze` | `admin, investigator` | `{text}` | `Context {mode, suggestion, language_hint, model, inference_ms, fallback_reason, input_truncated, json_valid}` |
| `POST` | `/api/v1/investigations` | `admin, investigator` | `Start {complaint_id, websites?, domains?, request_key?}` | `202 Status` (persists `created_by`, idempotent `request_key`, `409` conflict) |
| `GET` | `/api/v1/investigations/{uid}` | Any auth | path `uid` | `Status` |
| `GET` | `/api/v1/investigations/{uid}/agents` | Any auth | path `uid` | `list[Execution]` (10 LangGraph nodes) |
| `GET` | `/api/v1/investigations/{uid}/results` | Any auth | path `uid` | `dict` (includes `payment_risk`, `website_intel_ids`, `classification_ids`) |
| `POST` | `/api/v1/investigations/{uid}/cancel` | `admin, investigator` | path `uid` | `Status` (`409` already ended) |
| `GET` | `/api/v1/complaints/{cid}/risk-history` | Any auth | path `cid` | `list[History]` (`404` missing complaint, `200 []` none) |
| `GET` | `/api/v1/investigations/{uid}/evidence` | Any auth | path `uid` | `list[Metadata]` |
| `POST` | `/api/v1/investigations/{uid}/evidence` | `admin, investigator` | `Upload {kind, source, content_base64}` | `201 Metadata` (`409` locked after review) |
| `GET` | `/api/v1/evidence/{eid}/verify` | Any auth | path `eid` | `{intact: bool}` |
| `GET` | `/api/v1/evidence/{eid}/download` | Any auth | path `eid` | `application/octet-stream` (`409` tamper) |
| `GET` | `/api/v1/investigations/{uid}/report` | Any auth | path `uid` | `Export` (JSON, `preliminary` / `officer-reviewed`) |
| `GET` | `/api/v1/investigations/{uid}/report.pdf` | Any auth | path `uid` | `application/pdf` (shaped Tamil + `/ActualText`) |
| `POST` | `/api/v1/investigations/{uid}/review` | `admin, reviewer` | `Decision {decision, comment, findings?}` | `Verdict` (`403` self-review forbidden) |
| `GET` | `/api/v1/audit` | `administrator` | `skip=0, limit=1..200` | `list[Event]` |
| `GET` | `/api/v1/dashboard` | Any auth | `since?=YYYY-MM-DD` | `Stats` |
| `GET` | `/api/v1/dashboard/investigations` | Any auth | `status?, review_queue?, order?, complaint_id?, skip, limit` | `Page {total, items}` |

### Step 2 — Intelligence & Collection (13 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `POST` | `/api/v1/intelligence/blacklist/import` | `admin, investigator` | `{entries: [...]}` (1–500) | `{imported, updated, invalid, errors}` |
| `GET` | `/api/v1/intelligence/blacklist` | Any auth | `indicator_type?, status?, source?, skip, limit` | `{total, items}` |
| `GET` | `/api/v1/intelligence/blacklist/lookup` | Any auth | `indicator_type, value` | `{status, local_source_checked, external_source_status, matches, note}` (`Unknown` vs `Not Found`) |
| `PUT` | `/api/v1/intelligence/indicators/status` | `admin, investigator, reviewer` | `IndicatorStatusUpdate` | `IndicatorStatusOut` (7 persistent statuses) |
| `GET` | `/api/v1/intelligence/indicators/status` | Any auth | `indicator_type?, status?, skip, limit` | `{total, items}` |
| `POST` | `/api/v1/intelligence/correlation/lookalikes` | Any auth | `{candidates, references?, max_edit_distance}` | `{total_leads, reference_count, items}` |
| `POST` | `/api/v1/intelligence/infrastructure/correlate` | `admin, investigator` | `{case_id?, source?, records}` | `{total_relations, items}` (7 relation types) |
| `GET` | `/api/v1/intelligence/infrastructure/relations` | Any auth | `relation_type?, pivot_value?, case_id?, skip, limit` | `{total, items}` |
| `POST` | `/api/v1/collection/website` | `admin, investigator` | `{url, case_id?, use_cache?}` | `{job_id, status, ..., preserved_evidence_ids, website_intel_id?}` (`disabled` by default) |
| `POST` | `/api/v1/collection/domain` | `admin, investigator` | `{host, use_cache?}` | RDAP/DNS/TLS/ASN/history provenance dict (`disabled` by default) |
| `GET` | `/api/v1/collection/jobs` | Any auth | `status?, skip, limit` | `{total, items}` |
| `GET` | `/api/v1/collection/jobs/{job_id}` | Any auth | path `job_id` | `JobOut` (`404` missing) |
| `POST` | `/api/v1/collection/jobs/{job_id}/cancel` | `admin, investigator` | path `job_id` | `JobOut` (`404` missing) |

### Step 3 — Processing, Verification, Records, Notices & Monitoring (26 ops)

| Method | Path | Roles | Request / Query | Response / Notes |
|---|---|---|---|---|
| `POST` | `/api/v1/processing/scoring-configs` | `administrator` | `{version_tag, scope, weights, thresholds, activate, notes?}` | `201 ScoringConfigOut` (`409` dup tag) |
| `GET` | `/api/v1/processing/scoring-configs` | Any auth | `scope?=payment\|website` | `list[ScoringConfigOut]` |
| `GET` | `/api/v1/processing/taxonomy` | Any auth | — | `list[{code, label, website_type}]` (21+ categories) |
| `POST` | `/api/v1/processing/taxonomy` | `administrator` | `{code, label, website_type?}` | `201 {registered, count}` |
| `POST` | `/api/v1/processing/classifications` | `admin, investigator` | `ClassificationCreateIn` | `201 ClassificationOut` |
| `GET` | `/api/v1/processing/classifications` | Any auth | `verification_status?, skip, limit` | `{total, items}` |
| `GET` | `/api/v1/processing/classifications/{cid}` | Any auth | path `cid` | `ClassificationOut + review_history` |
| `POST` | `/api/v1/processing/classifications/{cid}/verify` | `admin, reviewer` | `VerifyClassificationIn` | `{classification, enforcement_approved, action_id}` (`403` self-review) |
| `POST` | `/api/v1/processing/website-intel` | `admin, investigator` | `WebsiteIntelIn` | `201 WebsiteIntelOut` |
| `GET` | `/api/v1/processing/website-intel` | Any auth | `complaint_id?, domain?, risk_level?, verification_status?, blacklist_status?, skip, limit` | `{total, items}` |
| `GET` | `/api/v1/processing/website-intel/export` | Any auth | `format=csv\|xlsx\|json, risk_level?, verification_status?` | Downloadable attachment (`nosniff`) |
| `GET` | `/api/v1/processing/website-intel/{wid}` | Any auth | path `wid` | `WebsiteIntelOut` (`404` missing) |
| `POST` | `/api/v1/processing/notice-templates` | `administrator` | `NoticeTemplateIn` | `201 {id, code, name}` (`409` dup) |
| `GET` | `/api/v1/processing/notice-templates` | Any auth | — | `list[{id, code, name, category, legal_disclaimer}]` |
| `POST` | `/api/v1/processing/notices/draft` | `admin, investigator, reviewer` | `{classification_id, template_code, reviewer_remarks?, evidence_refs?}` | `201 DraftNoticeOut` (`409` unverified/benign) |
| `GET` | `/api/v1/processing/notices` | Any auth | `skip, limit` | `{total, items}` |
| `GET` | `/api/v1/processing/notices/{nid}/docx` | Any auth | path `nid` | OOXML `.docx` attachment (`nosniff`) |
| `GET` | `/api/v1/processing/notices/{nid}/pdf` | Any auth | path `nid` | `application/pdf` attachment (`nosniff`) |
| `POST` | `/api/v1/monitoring/targets` | `admin, investigator` | `{target, target_type, interval_seconds, enabled}` | `201 MonitorTargetOut` (`409` dup) |
| `GET` | `/api/v1/monitoring/targets` | Any auth | `enabled?, skip, limit` | `{total, items}` |
| `PATCH` | `/api/v1/monitoring/targets/{tid}` | `admin, investigator` | `{interval_seconds?, enabled?}` | `MonitorTargetOut` |
| `POST` | `/api/v1/monitoring/targets/{tid}/run` | `admin, investigator` | path `tid` | Check result (`disabled` if `TN_MONITORING_ENABLED!=1`) |
| `POST` | `/api/v1/monitoring/targets/{tid}/cancel` | `admin, investigator` | path `tid` | `MonitorTargetOut` |
| `GET` | `/api/v1/monitoring/targets/{tid}/snapshots` | Any auth | `skip, limit` | `{total, items}` |
| `GET` | `/api/v1/monitoring/alerts` | Any auth | `acknowledged?, skip, limit` | `{total, items}` |
| `GET` | `/api/v1/monitoring/alerts/export` | Any auth | `format=csv\|xlsx` | Downloadable attachment (`nosniff`) |

## Required Frontend Integration Updates (Not Modified Here)

1. **Complaints & Uploads:** Display optional `source_metadata` for NCRP imports (`ComplaintResponse`).
2. **Investigation Results:** Render new `payment_risk`, `website_intel_ids`, and `classification_ids` keys from `/investigations/{uid}/results`.
3. **Human Verification:** Handle `403 "Independent reviewer required"` on self-review, and wire `/processing/classifications/{cid}/verify` for per-flag verdicts & category modification.
4. **New Intelligence & Processing Views:** Connect `/intelligence/*` (blacklist, indicator status, look-alikes, infra relations), `/collection/*` (website/domain jobs), `/processing/website-intel*` (consolidated table + CSV/XLSX/JSON exports), `/processing/scoring-configs`, `/processing/notices*` (draft-only DOCX/PDF), and `/monitoring/*` (targets, snapshots, alerts & exports).
5. **Expanded Indicator Types:** Support badges/labels for `instagram_handle`, `facebook_profile`, `telegram_handle`, `whatsapp_link`, and `payment_link`.
6. **Payment Analysis:** Surface `payment_methods`, `gateway_domains`, `beneficiaries`, `observed_evidence`, and `suspected_findings` alongside existing fields.
