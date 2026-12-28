# Phase 4.6 officer authentication

Open [Officer sign-in](http://127.0.0.1:5173/login) on the local frontend. Select a demo account and submit the form. The selector draws from the mock verification service. People can also enter the demonstration credentials manually.

| Role | Username | Public demonstration password |
|---|---|---|
| Administrator | admin_demo | Demo@123 |
| Investigator | investigator_demo | Demo@123 |
| Reviewer | reviewer_demo | Demo@123 |
| Analyst | analyst_demo | Demo@123 |

Only the four seeded accounts authenticate. The verifier normalizes the username, enforces enabled status and audits outcomes. Enter real officer credentials only in the future authorized backend environment. Remember username writes the username alone to the browser. Passwords exist in the current form and in the public demo fixture.

## Session lifecycle

The Zustand auth store in src/store/auth.ts coordinates verification, restoration and logout. It stores an opaque identifier, officer reference and issuance and activity timestamps in sessionStorage. Role and profile data are loaded from the current officer row on restoration. Missing, disabled or corrupted records invalidate restoration. The root layout listens for database revisions and focus changes. Protected routes wait for initialization. The browser checks expiry after 30 minutes of inactivity or eight hours since issuance, whichever comes first. Key and pointer activity can extend an unexpired idle deadline, with writes throttled to 30 seconds. Settings contains an explicit expiry demonstration.

Logout and switch-account clear session storage and unmount the workspace before returning to sign-in. Audit recording is best effort during logout. A valid session survives refreshes in its tab. A safe redirect allowlist accepts registered module paths and notifications. The destination is checked again against the new role. Session identifiers are never included in URLs.

## Permission matrix

| Capability | Administrator | Investigator | Reviewer | Analyst |
|---|---|---|---|---|
| Common dashboard, complaint and intelligence reads, investigation reads, evidence and reports | Yes | Yes | Yes | Yes |
| Personal preferences, help and eligible notifications | Yes | Yes | Yes | Yes |
| New complaint, import and investigation actions | Yes | Yes | — | — |
| Officer review queue and decisions | Yes | — | Yes | — |
| Officer profile management, audit and administrative settings | Yes | — | — | — |

The shared allows helper implements these grants. The backend explicitly includes administrator in its allowlist and uses endpoint-specific overrides for review, account administration and audit. The frontend additionally reserves the system-status administration page for administrators. Personal settings remain available to all roles. Review decisions require a completed or partial case, a valid review decision, and a different officer from the case owner. Approval also verifies linked evidence. The owner rule is a prototype restriction enforced for both investigators and administrators in Phase 4.14 — see [OFFICER_REVIEW.md](OFFICER_REVIEW.md).

The central route configuration attaches permissions to the existing workspace routes. RequireAuth supplies the common workspace boundary. RequirePermission renders the 403 page in place with the requested module. Unknown workspace routes display 404 after authentication. Public routes are /login, /session-expired and the independent /design-system reference. The latter uses component examples. Sidebar visibility, related links and dashboard actions use the same grants. The mock services check current officer state and permissions again during execution. Supplied actor IDs must agree with the session.

## Notifications, administration and audit

Existing notifications without recipient metadata are broadcast to users with eligible read access. Seeded data also includes a reviewer-targeted example. New read marks are per officer. Existing read flags provide the starting state. Notification titles are translated fixture labels. Resource references must remain valid and the destination passes the route guard. The profile menu shows the current name, username, synthetic reference, translated role and active state.

Administration controls are restricted in Settings and the mock adapter. They bypass simulation for a valid administrator session. If a simulated unavailable, internal or permission error prevents sign-in, the administrator simulation recovery button verifies the same credentials against a valid, enabled administrator record before allowing access to Settings. Corrupted business storage fails closed. A trusted saved copy or deliberate browser-site storage recovery is required for that situation. Dataset reset preserves preferences and causes current accounts to be revalidated.

The mock audit records login outcomes, disabled-account attempts, recovery sign-ins, logout, switching accounts, expiry, invalid restoration and route denial. Route denial is deduplicated per navigation. The audit descriptions and metadata exclude passwords and session identifiers. Browser data, audit logs and permissions are editable. This phase models officer access flows for the prototype.

## Verification and future integration

Run npm run lint, npm run build, npm run test:showcase, npm run test:shell, npm run test:mock and npm run test:auth. Browser scripts use isolated Chrome contexts and a Vite server at 127.0.0.1:5173. The automated checks include English and Tamil, responsive layouts, expiry, denied routes, session restoration, evidence review, admin controls and sampled axe scans. Human accessibility and cross-browser audits remain separate.

The future integration must use the actual FastAPI login and logout contract, secure session storage or deployment-appropriate cookies, server authorization on each action and server-authoritative audit logs. See [API_MAPPING.md](API_MAPPING.md). Login, session, access and audit in this phase run entirely in the browser.

## Phase 4.15 account governance & session invalidation

- Newly created and password-reset synthetic accounts derive random 16-byte salted **PBKDF2-SHA256** hashes (`120,000` iterations) via Web Crypto; unmodified seed accounts continue using `Demo@123`. Production uses server-side Argon2id.
- `SessionRecord.accountVersion` is compared against `Officer.sessionVersion` inside `currentOfficer(db)`. Role changes, deactivation, and password resets bump `sessionVersion` so stale elevated sessions invalidate across open tabs.
- Last-administrator protection (`409 conflict`) and self-deactivation/self-demotion guards (`403 forbidden`) are enforced inside Web Locks-serialized transactions. See [ADMINISTRATION.md](ADMINISTRATION.md).

## Phase 5.2 real FastAPI authentication mode

When `VITE_DATA_MODE=api`, authentication connects directly to `POST /api/v1/auth/login` (Argon2id, opaque bearer token) and `POST /api/v1/auth/logout` (server-side revocation). Tokens stay strictly in memory (`apiSession.ts`) with monotonic `sessionEpoch` stale-`401` protection, server-authoritative `expires_at` timers, capability-gated business routes, and zero mock fallback. See [API_AUTHENTICATION.md](API_AUTHENTICATION.md).
