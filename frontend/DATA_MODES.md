# Data Modes & Runtime Configuration (Phase 5.1)

The frontend supports two explicit, startup-validated data modes selected via public Vite environment variables (see `.env.example`):

| Variable | Default | Valid Values | Purpose |
|---|---|---|---|
| `VITE_DATA_MODE` | `mock` | `mock` \| `api` | Selects `mockServices` or real `apiAdapter` |
| `VITE_API_BASE_URL` | `/api/v1` | Relative path or `http(s)://` URL | Backend API prefix (duplicate `/api/v1` rejected) |
| `VITE_API_TIMEOUT_MS` | `15000` | Integer `1000`–`120000` | Default HTTP request timeout |
| `VITE_API_HEALTH_TIMEOUT_MS` | `5000` | Integer `1000`–`30000` | Health probe timeout |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:8000` | `http(s)://` origin | Used only by `vite.config.js` dev proxy |

Invalid configuration values fail closed with an understandable startup screen (`ConfigErrorShell`) rather than silently defaulting.

## Mode Isolation Guarantees

- **Mock mode (`VITE_DATA_MODE=mock`, default)**:
  - Preserves all Phase 4.1–4.16 workflows, demo accounts (`Demo@123`), LocalStorage database, and 20 mock regression suites.
  - Makes **zero** HTTP requests to FastAPI.
  - `/connection` displays **Mock mode (simulated)** and the capability registry.
- **API mode (`VITE_DATA_MODE=api`)**:
  - Uses `createApiServices()` and `createApiHealthService()`.
  - Never initializes `tnci.mock.database`, never starts mock execution timers, and ignores any leftover `tnci.mock.session`.
  - Never silently falls back to mock data when FastAPI is unavailable or returns an error.
  - Gates business workspaces until their respective Phase 5 integration while supporting real officer sign-in, logout, `/connection`, `/settings` preferences, and `/help`. See [API_AUTHENTICATION.md](API_AUTHENTICATION.md).

## Startup Commands

### Mock mode (default)
```powershell
cd frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

### API mode (with same-origin Vite dev proxy)
```powershell
cd frontend
$env:VITE_DATA_MODE='api'
$env:VITE_API_BASE_URL='/api/v1'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

### Development Proxy vs Production Reverse Proxy

`vite.config.js` proxies **only `/api/v1`** to `VITE_API_PROXY_TARGET` (`http://127.0.0.1:8000`), keeping development traffic same-origin on loopback without widening CORS. In production, serve the static `dist/` bundle behind a reverse proxy (e.g., Nginx / Caddy) forwarding `/api/v1` to FastAPI over TLS.

## Verification

```powershell
npm.cmd run test:api-mode
```
