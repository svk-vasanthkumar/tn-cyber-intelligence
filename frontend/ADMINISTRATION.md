# Phase 4.15 Administration & Officer Management

Phase 4.15 implements synthetic demonstration officer management, role and permission reference, last-administrator protection, PBKDF2-SHA256 prototype credential derivation, and session version invalidation. All actions are gated by the central `administer` permission inside `src/services/mock/permissions.ts`.

## Verified Backend API Mapping vs Prototype Extensions

| Capability | Backend Reference (`backend/app/core/security.py`) | Frontend Phase 4.15 |
|---|---|---|
| Username rule | `^[A-Za-z0-9_.-]{3,64}$` | Normalized lowercase `^[a-z0-9_.-]{3,64}$` |
| Minimum passphrase | `14` chars (max `256`), Argon2id server-side | `14` chars (max `256`), PBKDF2-SHA256 browser-side (prototype-only) |
| Supported roles | `administrator`, `investigator`, `reviewer`, `analyst` | Exact same 4 roles |
| Create officer | `POST /api/v1/auth/officers` (`201`, `409` duplicate) | `services.officers.create` (`201`, `409`, `422`) |
| Officer listing / detail / profile edit | Prototype extension | `services.officers.list`, `.detail`, `.update` |
| Role changes | Prototype extension | `services.officers.changeRole` (bumps `sessionVersion`) |
| Account activation / deactivation | `Officer.active` column | `services.officers.setActive` (bumps `sessionVersion` on deactivate) |
| Password reset | Prototype extension | `services.officers.resetPassword` (no email/SMS/public link; bumps `sessionVersion`) |
| Last-admin & self-protection | Prototype extension | Enforced inside Web Locks `transact()` (`403` self, `409` last admin) |

## Password Handling & Security Disclosure

- Unmodified seeded demonstration accounts continue to authenticate using the public prototype credential (`Demo@123`).
- Newly created and password-reset accounts derive a random 16-byte salted **PBKDF2-SHA256** hash (`120,000` iterations) via Web Crypto before entering `transact()`. No plaintext password is ever stored in LocalStorage, logged to audit events, or exported.
- `toPublicOfficer()` strips all credential metadata (`credentialScheme`, `credentialSalt`, `credentialIterations`, `credentialHash`) from every service return value.
- **Browser-side credential derivation is prototype-only and does not provide production authentication security.** Real authentication and Argon2id verification remain FastAPI server responsibilities in Phase 5.

## Session Invalidation & Active Executions

- `SessionRecord` stores `accountVersion` matched against `Officer.sessionVersion` inside `currentOfficer(db)`.
- Role changes, account deactivation, and password resets increment `sessionVersion`, causing active sessions (including other open tabs via `storage` event + `subscribe`) to fail with `401 unauthorised` and clear stale elevated permissions.
- Deactivating an officer preserves all historical investigations, reviews, reports, and audit records without reassignment or silent cancellation. Already running synthetic agent executions continue under their captured `runId`.

## Routes

| Route | Component (lazy) | Permission |
|---|---|---|
| `/admin/officers` | `OfficerListPage` | `administer` |
| `/admin/officers/new` | `OfficerCreatePage` | `administer` |
| `/admin/permissions` | `PermissionsReferencePage` | `administer` |
| `/admin/officers/:officerId` | `OfficerDetailPage` | `administer` |
| `/admin/officers/:officerId/edit` | `OfficerEditPage` | `administer` |

## Test Coverage

Covered by `npm run test:admin` (`frontend/tests/admin.mjs`), verifying route/service RBAC, officer creation, duplicate/invalid role rejection, PBKDF2-SHA256 storage hygiene, profile edit, role change, password reset, inactive login rejection, self-protection, last-admin protection, historical preservation, cross-tab session invalidation, 6 responsive widths, dark Tamil 115%, and axe-core WCAG 2.1 AA scans.

## Connected officer administration

API mode supports account creation and a reference matrix for actual server permissions. Account directory and update operations remain mock features. See [Connected officer administration](API_OFFICER_ADMINISTRATION.md).
