# Real FastAPI Digital Intelligence, Correlation & Graph (Phase 5.3)

Phase 5.3 integrates indicator extraction, occurrence-level indicator browsing, shared indicator correlation, dynamic connected-component clusters, and the bipartite relationship graph with real FastAPI endpoints when `VITE_DATA_MODE=api`.

## Verified Backend Operation Inventory

| Method & Path | Operation | Roles | Contract |
|---|---|---|---|
| `POST /api/v1/indicators/extract/{complaint_id}` | Single complaint extraction | `administrator`, `investigator` | `ExtractionResponse { complaint_id, complaint_ref, total_detected, newly_saved, duplicates, indicators[] }` (`404` missing) |
| `GET /api/v1/indicators/?skip=0&limit=50&indicator_type?&complaint_id?` | List occurrence rows | All 4 roles | `IndicatorListResponse { total, items }` (`id DESC`) |
| `POST /api/v1/correlation/extract-pending?limit=100` | Batch pending extraction | `administrator`, `investigator` | `limit` 1–500 → `BulkExtractionResponse` |
| `GET /api/v1/correlation/shared-indicators?min_complaints=2&indicator_type?` | Shared normalized matches | All 4 roles | `CorrelationResponse { total_correlations, items[] }` |
| `GET /api/v1/correlation/clusters?min_complaints=2` | Dynamic clusters | All 4 roles | `ClusterResponse { total_clusters, items[] }` |
| `GET /api/v1/correlation/graph?min_complaints=2&limit=100` | Bipartite relationship graph | All 4 roles | `GraphResponse { total_nodes, total_edges, nodes[], edges[] }` |

Verified backend indicator types (10): `url`, `domain`, `ip_address`, `email`, `phone`, `upi`, `ethereum_candidate`, `bitcoin_candidate`, `social_profile`, `messaging_link`.

## Occurrence Model & Grouping

- `GET /api/v1/indicators/` returns **occurrence-level rows** per complaint — NOT a canonical indicator table.
- `groupApiIndicatorOccurrences()` groups rows deterministically by `(indicatorType, normalizedValue)`, counting distinct `complaintId`s separately from total occurrences and never merging distinct types.
- When `total > items.length`, the grouped view explicitly displays a partial-page warning so officers never confuse loaded-page counts with global database totals.
- Detail links use deterministic base64url keys (`encodeApiIndicatorKey`) encoding `[indicatorType, normalizedValue]`.
- All suspicious URLs/domains/handles are defanged (`defangApiIndicator`) and never opened automatically or fetched live.

## Correlation & Graph Semantics

- Backend clusters (`CLUSTER-{min_id:06d}`) are computed **dynamically on read** via connected components and are **not persisted in SQLite**. Every item carries `review_status: "unreviewed"`.
- The relationship graph renders actual backend `complaint-{id}` ↔ `indicator-{sha256}` nodes linked by `contains_indicator` edges.
- Display caps remain `150` nodes and `300` edges with a truncation notice, accompanied by an accessible HTML relationship table and formula-safe JSON/CSV exports.
- Investigation nodes remain deferred until Phase 5.5.

## Testing & Handoff

- Fixture HTTP suite: `npm run test:api-intelligence-client`
- API-mode browser suite: `npm run test:api-intelligence`
- Real isolated FastAPI test verified extraction, occurrence persistence, shared indicators (`phish-demo.example` across 3 complaints), dynamic cluster (`complaint_count=3`, `review_status="unreviewed"`), and bipartite graph (`5` nodes, `6` edges).
- **Phase 5.4 / 5.5 handoff**: Real investigation creation, execution polling, and agent monitoring remain capability-gated until the next integration phase.
