# API Client Foundation (Phase 5.1)

The reusable Fetch-based HTTP client lives under `src/services/http/` (named `http/` rather than `api/` so Vite dev module URLs never collide with `/api/` runtime isolation assertions) and introduces **zero new npm dependencies**.

## Architecture

| File | Responsibility |
|---|---|
| `src/config/runtime.ts` | Validates `VITE_DATA_MODE`, `VITE_API_BASE_URL`, timeouts; exports frozen `runtimeConfig` and `runtimeConfigError` |
| `src/services/http/types.ts` | Shared `HttpMethod`, `QueryParams`, `ApiResponseFormat`, `RequestOptions` |
| `src/services/http/tokenProvider.ts` | `TokenProvider` interface (`getToken`, `onUnauthorized`); never reads mock `sessionStorage` |
| `src/services/http/errors.ts` | `ApiError`, status mapping (`400`–`504`, `429`, `501`), FastAPI `422` parser (both custom `{ detail, fields }` and standard `{ detail: [...] }`), traceback scrubbing |
| `src/services/http/client.ts` | Native `fetch` client supporting `GET`/`POST`/`PUT`/`PATCH`/`DELETE`, query encoding, JSON, `FormData` (auto multipart boundary), `Blob`, `text`, `void`/`204`, `AbortSignal`, timeouts, zero automatic mutation retries |
| `src/services/http/dto/health.ts` | Runtime-validated `BackendHealthDto` matching `backend/app/api/health.py` |
| `src/services/http/mappers/health.ts` | Maps transport DTO to frontend `BackendHealthResult` (`checkedAt`, `roundTripMs`) |
| `src/services/http/capabilities.ts` | Explicit `API_CAPABILITIES` integration status registry (`integrated`, `pending`, `unsupported-by-backend`, `mock-only`) |
| `src/services/http/adapter.ts` | Real API adapter foundation; unintegrated methods reject with `ServiceError('not_integrated')` (`501`) — zero silent fallback |

## Security & DTO Strategy

- **No secret env vars**: `VITE_*` values are public bundled client config.
- **Duplicate prefix guard**: `buildApiUrl()` rejects paths repeating `/api/v1` and rejects absolute external URLs.
- **Authorization safety**: `Authorization: Bearer` attaches only when `requireAuth !== false`, a non-empty token is returned by `TokenProvider`, and the target matches the configured origin. Public endpoints (`/health`) pass `requireAuth: false`.
- **No sensitive logging**: Passwords, bearer tokens, complaint narratives, and evidence payloads are never logged.
- **DTO separation**: Backend `snake_case` transport types stay inside `src/services/http/dto/`; mappers convert to frontend `camelCase` domain types with runtime validation rather than bare TypeScript assertions.

## Testing

```powershell
npm.cmd run test:api-client
```

`tests/api-client.mjs` loads the real TypeScript modules via Vite SSR against a controlled local `node:http` fixture server (distinct from real FastAPI smoke testing).
