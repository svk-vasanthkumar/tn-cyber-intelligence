# Setup Guide — TN Cyber Intelligence

This guide covers local Windows and cross-platform setup for both the FastAPI backend and the React frontend, plus optional local AI (`Ollama`) configuration.

## Prerequisites

- **Python 3.13** (backend virtual environment at `backend/venv`)
- **Node.js 22+** and `npm` (frontend packages in `frontend/node_modules`)
- Optional: **Ollama** bound to `127.0.0.1:11434` with `tn-cyber-ai:latest` (based on `qwen2.5:1.5b`)
- Optional: **Google Chrome** for Playwright browser tests and headless screenshot capture

## 1. Backend Setup

```powershell
Set-Location backend
if (!(Test-Path .\venv\Scripts\python.exe)) { py -3.13 -m venv venv }
$py = ".\venv\Scripts\python.exe"
& $py -m pip install -r requirements.txt
& $py -m pip check
& $py migrate.py
& $py bootstrap.py
& $py -m uvicorn main:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

### Bootstrap Rules
- Run `bootstrap.py` **once** in an interactive terminal to create the initial administrator account.
- No default credentials exist.
- Username: 3–64 ASCII letters, digits, dots, hyphens, or underscores.
- Passphrase: **minimum 14 characters** (excluding outer whitespace), maximum 256 characters.
- Keep the server on loopback (`127.0.0.1`) with `--workers 1` for SQLite single-worker safety.

## 2. Backend Environment Variables

Reference template: `backend/.env.example`.

| Variable | Default | Purpose |
|---|---|---|
| `TN_TOKEN_MINUTES` | `60` | Session bearer token lifetime (1–1440 minutes). |
| `TN_DB_PATH` | `backend/tn_cyber.db` | Override SQLite database path (used for isolated tests). |
| `TN_OLLAMA_ENABLED` | `0` | Set `1` to enable optional local Ollama analysis. |
| `TN_OLLAMA_MODEL` | `tn-cyber-ai` | Local model tag (`:latest` resolved automatically). |
| `TN_OLLAMA_PORT` | `11434` | Loopback Ollama port. |
| `TN_OLLAMA_TIMEOUT` | `45` | Chat timeout in seconds (1–120). |
| `TN_OLLAMA_KEEP_ALIVE` | `0` | Model keep-alive seconds (0 unloads after call). |
| `TN_NEW_DOMAIN_DAYS` | `30` | Threshold for newly registered domain indicators. |
| `TN_EXTERNAL_COLLECTION_ENABLED` | `0` | Keep `0` unless outbound website collection is explicitly authorised. |
| `TN_BROWSER_ENABLED` | `0` | Keep `0` unless headless browser capture is authorised. |
| `TN_BLACKLIST_FEEDS_ENABLED` | `0` | Keep `0` unless external threat feeds are authorised. |

## 3. Frontend Setup

Reference template: `frontend/.env.example`.

```powershell
Set-Location frontend
npm install
```

Create `frontend/.env.local` for connected API mode (do not store secrets in `VITE_*` variables):

```env
VITE_DATA_MODE=api
VITE_API_BASE_URL=/api/v1
VITE_API_PROXY_TARGET=http://127.0.0.1:8000
```

Run the development server:

```powershell
npm run dev
```

For production build checks:

```powershell
npm run lint
npm run build
```

## 4. Optional Local AI (Ollama)

Keep Ollama bound to loopback with cloud access disabled and single concurrency:

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_NO_CLOUD = "1"
$env:OLLAMA_NUM_PARALLEL = "1"
ollama serve
```

Verify available models with `ollama list`. Only recreate the custom tag if missing locally:

```powershell
ollama create tn-cyber-ai -f .\Modelfile
```

When `TN_OLLAMA_ENABLED=0` or Ollama is unavailable/busy/times out, the backend automatically uses deterministic rule-based fallback without failing investigations.

## 5. Migrations & Backups

- Run `backend/migrate.py` before starting the backend after schema upgrades.
- Schema version is tracked via SQLite `PRAGMA user_version` (current version: **3**).
- `migrate.py` creates verified backups under `backend/backups/` before applying additive migrations.
- Never run `migrate.py` against a live running server; stop the single worker first.

## 6. Security Notes

- Session tokens are held **only in browser memory** (never persisted to `localStorage` or `sessionStorage`).
- Do not expose the backend or Ollama daemon to a LAN/public interface.
- Tamil PDF export shapes Tamil runs via HarfBuzz (`uharfbuzz`) and Windows `Nirmala.ttc`. Hosts lacking compatible Tamil fonts fall back safely to escaped text while JSON remains the canonical Unicode record.
