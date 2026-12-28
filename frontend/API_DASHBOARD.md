# Connected dashboards

All four roles can call `GET /api/v1/dashboard`. The optional `since=YYYY-MM-DD` is an inclusive lower bound on the applicable creation timestamp or agent step start. The backend has one shared summary schema for all roles. The workspace changes metric emphasis and shortcuts by role.

| Data | Source and definition |
| --- | --- |
| Complaints | `total_complaints`, `pending`, `processed` (extracted), `categories` |
| Indicators | `total_indicators`, `indicator_types` |
| Investigations | `investigations` counts by status. Summing these disjoint groups gives the total. `active` is queued plus running. `completed` excludes partial. |
| Awaiting review | `review_queue` counts completed or partial cases whose review status is pending. |
| Risk | `risk_levels` counts assessments by level, which can differ from unique case counts. |
| Evidence and agents | `evidence_types` counts artifacts by kind, `evidence_bytes` sums artifact bytes, and `agents` counts steps by status. |
| Daily groups | `complaint_trend` and `investigation_trend` contain server-observed dates and counts. The summary does not fill missing dates or calculate historical percentage changes. |
| Service status | `database`, and `ollama` with model, availability, mode and optional reason. |

Administrators see operational metrics and officer, audit, and system links. Investigators see intake, extraction, case and evidence metrics plus creation and import links. Reviewers see queue and risk counts and the latest eligible cases, with review and report links. Analysts see read-only metrics with correlation and report links.

Recent cases reuse `GET /api/v1/dashboard/investigations`, requesting at most five rows. Reviewer rows use `review_queue=true`. That endpoint does not accept the summary's date filter. The summary does not include officer totals, report totals, global correlation counts, reviewer assignment, investigation ownership, or recent review history. Those figures are omitted.

Manual refresh cancels superseded requests. Successful data is held during refresh within the same account and filter, with the last successful refresh time and an error notice if the refresh fails. Existing chart cards include keyboard-accessible table views.
