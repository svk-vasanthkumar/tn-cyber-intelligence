from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agents.context import router as context_router
from app.agents.domain import router as domain_router
from app.agents.payment import router as payment_router
from app.agents.risk import router as risk_router
from app.agents.website import router as website_router
from app.api.artifacts import router as artifacts_router
from app.api.collection import router as collection_router
from app.api.complaints import router as complaint_router
from app.api.correlation import router as correlation_router
from app.api.dashboard import router as dashboard_router
from app.api.health import router as health_router
from app.api.indicators import router as indicator_router
from app.api.intelligence import router as intelligence_router
from app.api.investigations import router as investigations_router
from app.api.monitoring import router as monitoring_router
from app.api.processing import router as processing_router
from app.api.reports import router as reports_router
from app.api.review import router as review_router
from app.api.uploads import router as upload_router
from app.core.config import (
    ALLOWED_ORIGINS,
    API_PREFIX,
    EVIDENCE_DIR,
    PROJECT_NAME,
    PROJECT_VERSION,
    UPLOAD_DIR,
)
from sqlalchemy.orm import Session

from app.core.database import engine
from app.core.security import BodyLimit, authorize
from app.core.security import router as auth_router
from app.services.collector import recover_interrupted_jobs
from app.services.monitoring import recover_interrupted_monitoring
from app.services.workflow import recover_interrupted


@asynccontextmanager
async def lifespan(app: FastAPI):

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)

    with engine.connect() as conn:
        if conn.exec_driver_sql("PRAGMA user_version").scalar() != 3:
            raise RuntimeError("Run python migrate.py before startup")

    with Session(engine) as db:
        recover_interrupted(db)
        recover_interrupted_jobs(db)
        recover_interrupted_monitoring(db)

    yield

    engine.dispose()


app = FastAPI(
    title=PROJECT_NAME,
    description="AI-Powered Cyber Patrolling & Digital Intelligence",
    version=PROJECT_VERSION,
    lifespan=lifespan,
)


# Register BodyLimit before CORSMiddleware so 413 responses carry CORS headers.
app.add_middleware(BodyLimit)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, exc: RequestValidationError):
    return JSONResponse(
        {
            "detail": "Invalid request",
            "fields": [list(e["loc"][:2]) for e in exc.errors()[:10]],
        },
        422,
    )


@app.get("/", tags=["System"])
def home():

    return {
        "status": "running",
        "project": PROJECT_NAME,
        "version": PROJECT_VERSION,
        "documentation": "/docs",
    }


app.include_router(auth_router, prefix=API_PREFIX)
app.include_router(health_router, prefix=API_PREFIX)
for router in (
    complaint_router,
    upload_router,
    indicator_router,
    correlation_router,
    website_router,
    domain_router,
    payment_router,
    context_router,
    investigations_router,
    risk_router,
    artifacts_router,
    reports_router,
    review_router,
    dashboard_router,
    intelligence_router,
    collection_router,
    processing_router,
    monitoring_router,
):
    app.include_router(router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
