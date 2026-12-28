# Real FastAPI Authentication, Sessions & RBAC (Phase 5.2)

Phase 5.2 connects the frontend's existing authentication store, route guards, and login page to real FastAPI officer authentication when `VITE_DATA_MODE=api`, while keeping mock mode (`VITE_DATA_MODE=mock`) completely intact.

## Verified Backend Authentication Contract (`backend/app/core/security.py`)

| Operation | Method & Path | Auth | Request JSON | Response JSON | Notes |
|---|---|---|---|---|---|
| Login | `POST /api/v1/auth/login` | Public | `{ username, password }` | `{ access_token, token_type: "bearer", expires_at, role }` | Argon2id verification; 15 req/min/host (`429`); opaque `token_urlsafe(32)` stored as SHA-256 digest in `officer_sessions`; TTL `TN_TOKEN_MINUTES` (default `60`, `1–1440`); `401` for invalid or inactive officer |
| Logout | `POST /api/v1/auth/logout` | Bearer | None | `{ revoked: true }` | **Real server-side revocation** deleting the token digest row |
| Create Officer | `POST /api/v1/auth/officers` | Bearer (Admin) | `{ username, password, role }` | `201 { username, role }` | Connected administrator form in Phase 5.7 |

### Verified Backend Gaps (Documented Honestly)
- **No `GET /api/v1/auth/me` endpoint**: Identity is derived from the verified `SessionInfo` response + login username (`id = username`, `username = username`, `name = username`). No display name, rank, or department is fabricated.
- **No refresh-token endpoint**: Sessions expire strictly at server-returned `expires_at` and are never extended by client inactivity timers.

## Token Storage Decision (Memory-Only)

- Real bearer tokens reside strictly in JavaScript memory (`src/services/http/apiSession.ts`) — **never** in `LocalStorage`, `sessionStorage`, URLs, logs, or exports.
- A full browser reload safely clears the session and returns the officer to `/login` (recommended default without a `/auth/me` revalidation endpoint).
- A monotonic `sessionEpoch` prevents stale `401` responses or stale in-flight logins from corrupting or restoring a newer session.
- **HTTP `401` vs `403`**: Authenticated `401` clears the current session and redirects to `/session-expired`; `403` preserves the session and displays Access Denied.

## Capability Gating & Role Mapping

All four backend roles (`administrator`, `investigator`, `reviewer`, `analyst`) map directly to the central permission registry without escalating unknown roles. In API mode:
- `/dashboard` displays actual server aggregates with role-specific workspace actions.
- `/admin/officers`, `/admin/audit`, and `/admin/system` require administrator workspace access. Officer management beyond creation is unavailable and notifications remain gated.
- New administration requests validate server responses and reject results from an earlier session epoch.
- Leftover `tnci.mock.session` and `tnci.mock.database` are ignored/never initialized.

## Testing Commands

- Fixture unit/HTTP suite: `npm.cmd run test:api-auth-client`
- API-mode browser suite: `npm.cmd run test:api-auth`
- Full aggregate runner: `npm.cmd run verify:frontend`
