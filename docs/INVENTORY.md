# Backend inventory

## Tracked directory structure

The list excludes virtual environments, runtime data and backups. Analysis modules colocate their input and output models with the parser. Legacy shared schemas remain in app/schemas.

```text
backend/
  .env.example
  bootstrap.py
  main.py
  migrate.py
  requirements.txt
  app/
    __init__.py
  app/agents/
    __init__.py
    context.py
    correlation_agent.py
    domain.py
    extraction_agent.py
    payment.py
    risk.py
    website.py
  app/api/
    __init__.py
    artifacts.py
    complaints.py
    correlation.py
    dashboard.py
    health.py
    indicators.py
    investigations.py
    reports.py
    review.py
    uploads.py
  app/core/
    __init__.py
    config.py
    database.py
    security.py
  app/models/
    __init__.py
    complaint.py
    evidence.py
    indicator.py
    investigation.py
    risk_assessment.py
    workflow.py
  app/schemas/
    __init__.py
    complaint.py
    correlation.py
    indicator.py
    upload.py
  app/services/
    __init__.py
    complaint_service.py
    correlation_service.py
    evidence.py
    indicator_service.py
    reports.py
    upload_service.py
    workflow.py
  app/utils/
    __init__.py
    normalizer.py
    patterns.py
  tests/
    test_api.py
    test_auth.py
    test_context.py
    test_correlation.py
    test_dashboard.py
    test_domain.py
    test_evidence.py
    test_extraction.py
    test_migration.py
    test_payment.py
    test_reports.py
    test_review.py
    test_risk.py
    test_website.py
    test_workflow.py
```

## Delivery changes since aac3355

| Change | Backend file |
|---|---|
| Created | `.env.example` |
| Created | `app/agents/context.py` |
| Created | `app/agents/domain.py` |
| Updated | `app/agents/extraction_agent.py` |
| Created | `app/agents/payment.py` |
| Created | `app/agents/risk.py` |
| Created | `app/agents/website.py` |
| Created | `app/api/artifacts.py` |
| Created | `app/api/dashboard.py` |
| Created | `app/api/investigations.py` |
| Created | `app/api/reports.py` |
| Created | `app/api/review.py` |
| Updated | `app/core/config.py` |
| Updated | `app/core/database.py` |
| Created | `app/core/security.py` |
| Updated | `app/models/__init__.py` |
| Updated | `app/models/complaint.py` |
| Updated | `app/models/indicator.py` |
| Created | `app/models/workflow.py` |
| Created | `app/services/evidence.py` |
| Updated | `app/services/indicator_service.py` |
| Created | `app/services/reports.py` |
| Created | `app/services/workflow.py` |
| Created | `bootstrap.py` |
| Updated | `main.py` |
| Created | `migrate.py` |
| Updated | `requirements.txt` |
| Created | `tests/test_api.py` |
| Created | `tests/test_auth.py` |
| Created | `tests/test_context.py` |
| Created | `tests/test_dashboard.py` |
| Created | `tests/test_domain.py` |
| Created | `tests/test_evidence.py` |
| Created | `tests/test_migration.py` |
| Created | `tests/test_payment.py` |
| Created | `tests/test_reports.py` |
| Created | `tests/test_review.py` |
| Created | `tests/test_risk.py` |
| Created | `tests/test_website.py` |
| Created | `tests/test_workflow.py` |

Outside backend, the delivery updates README.md and .gitignore and adds docs/BACKEND_PROGRESS.md, docs/BACKEND.md, docs/API.md, docs/INVENTORY.md and docs/openapi.json.

## Environment

Python 3.13.9 on Windows. The project requirements file contains the direct pins. Ruff is a development tool only. The following installed distributions include transitive dependencies for reproducibility.

```text
PyYAML==6.0.5
SQLAlchemy==2.1.10
annotated-doc==0.0.7
annotated-types==0.8.0
anyio==4.16.0
argon2-cffi-bindings==26.2.0
argon2-cffi==25.1.0
certifi==2026.11.20
cffi==2.1.1
charset-normalizer==3.5.3
click==8.5.1
distro==1.9.0
et_xmlfile==2.0.0
fastapi==0.168.4
h11==0.16.0
httpcore2==2.18.2
httpcore==1.0.9
httpx2==2.18.2
httpx==0.29.0
idna==3.22
jsonpatch==1.49
jsonpointer==3.13
langchain-core==1.9.6
langchain-protocol==0.0.22
langgraph-checkpoint==4.4.2
langgraph-prebuilt==1.2.0
langgraph-sdk==0.4.17
langgraph==1.3.6
langsmith==0.18.3
meteorjson==3.13.0
numpy==2.5.5
openpyxl==3.1.5
opentelemetry-api==1.46.2
ormsgpack==1.13.1
packaging==26.4
pandas==3.1.2
pillow==13.0.0
pip==25.2
pycparser==3.12
pydantic==2.14.4
pydantic_core==2.50.5
python-dateutil==4.0.0
python-multipart==0.0.37
reportlab==5.2.0
requests-toolbelt==1.0.0
requests==2.34.2
ruff==0.17.8
sniffio==1.3.1
starlette==1.11.2
tenacity==9.2.1
truststore==0.10.5
typing-inspection==0.4.5
typing_extensions==4.16.0
tzdata==2026.6
urllib3==2.8.1
uuid_utils==1.3.0
uvicorn==0.58.0
websockets==17.4
xxhash==4.1.0
zstandard==0.26.0
zxing-cpp==3.2.2
```

## Local module commits

The final documentation commit follows this list.

```text
30c6e22 docs: record backend audit and implementation gates
5e2dcf1 feat: implement inert website and URL inspection
a3b3297 feat: parse offline RDAP, DNS and infrastructure relationships
3f56a52 feat: integrate passive payment extraction and offline QR parsing
6fbbc26 feat: validate local Ollama suggestions and degrade to bilingual rules
adfe0c4 feat: persist conditional LangGraph investigation executions
8b4bf0e feat: record versioned priority factors and evidence coverage
2626aa4 feat: store private evidence bytes and audit integrity checks
9c0d590 feat: export preliminary and reviewed investigation reports
009fc87 security: protect backend routes with Argon2 and expiring local sessions
2929f10 feat: gate officer approval on evidence integrity and audit decisions
f503d82 feat: aggregate complaint trends, review queue and investigation metrics
1eec096 refactor: back up SQLite before versioned migration and enforce unique indicators
9f2b155 feat: bind supplied snapshots and domain records to extracted case indicators
eaef494 fix: enforce explicit officer privileges and preserve agent retry records
f8b09e5 test: exercise isolated backend lifecycle, permissions, migration and concurrency
```

## Phase 3 additions and revisions

The preceding inventory records the first delivery. This phase adds the root Modelfile, backend/evaluate_ai.py, backend/live_workflow.py, backend/tests/multilingual.json and backend/tests/test_ai.py. The local adapter, workflow deadline, report renderer, environment example, requirements and tests for API, context and reports changed. The only new runtime package is uharfbuzz 0.57.0. The Windows Nirmala font stays on the host.

The README and API, backend, progress, inventory and OpenAPI documents were refreshed. See [setup](AI_SETUP.md), [evaluation](AI_EVALUATION.md) and [verification](BACKEND_VERIFICATION.md). Use git log --oneline 3905789..HEAD to inspect Phase 3 commits.
