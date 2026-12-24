# TN Cyber Intelligence

A local investigation backend for the Tamil Nadu Police Hackathon 2026. Officers can import complaints, find shared identifiers, inspect supplied fixtures, run a LangGraph workflow and review preliminary findings. The API never visits complaint URLs or performs enforcement. Use synthetic material for demonstrations.

## Phase 3 local AI

The optional local provider supports tn-cyber-ai. It stays off until explicitly enabled. Follow [AI setup](docs/AI_SETUP.md) for single-worker startup, [multilingual evaluation](docs/AI_EVALUATION.md) for actual results and [backend verification](docs/BACKEND_VERIFICATION.md) for the live workflow. Deterministic evidence remains authoritative for scoring. This Windows installation supports shaped Tamil PDF output.

## Windows quick start

Run from the repository root with Python 3.13.9. The existing environment already contains the dependencies. For a new checkout, create the environment and install the pinned direct dependencies.

```powershell
Set-Location backend
if (!(Test-Path .\venv\Scripts\python.exe)) { py -3.13 -m venv venv }
$py = ".\venv\Scripts\python.exe"
& $py -m pip install -r requirements.txt
& $py -m pip check
& $py migrate.py
& $py bootstrap.py
& $py -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Run bootstrap once in an interactive terminal. Choose a 3–64 character username using letters, numbers, dots, hyphens or underscores and a unique passphrase of at least 14 characters. No default account exists. Subsequent starts need only the last command with `$py` set. Swagger is at [localhost docs](http://127.0.0.1:8000/docs). Use JSON login and paste only the returned token into **Authorize**. Keep the server on loopback with one worker.

## Verification

```powershell
# From backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

Tests use synthetic records, temporary SQLite files or memory, mocked Ollama and in-process HTTP. No running server or model is required.

- [Operator guide and synthetic walkthrough](docs/BACKEND.md)
- [Frontend API contract](docs/API.md) and [OpenAPI snapshot](docs/openapi.json)
- [Implementation tracker](docs/BACKEND_PROGRESS.md)
- [Code and dependency inventory](docs/INVENTORY.md)

This is a local hackathon MVP. It has no production accreditation or legal evidence certification. The React project is separate.
