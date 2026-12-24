
from contextlib import asynccontextmanager

from fastapi import FastAPI,Depends,Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from app.core.security import router as auth_router,BodyLimit,authorize
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import Base, engine
import app.models

from app.core.config import (
    PROJECT_NAME,
    PROJECT_VERSION,
    API_PREFIX,
    ALLOWED_ORIGINS,
    UPLOAD_DIR,
    EVIDENCE_DIR
)

from app.api.health import router as health_router
from app.api.complaints import router as complaint_router
from app.api.uploads import router as upload_router
from app.api.indicators import router as indicator_router
from app.api.correlation import router as correlation_router


@asynccontextmanager
async def lifespan(app: FastAPI):

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)

    with engine.connect() as conn:
        if conn.exec_driver_sql("PRAGMA user_version").scalar()!=1:
            raise RuntimeError("Run python migrate.py before startup")

    yield

    engine.dispose()


app = FastAPI(
    title=PROJECT_NAME,
    description="AI-Powered Cyber Patrolling & Digital Intelligence",
    version=PROJECT_VERSION,
    lifespan=lifespan
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization","Content-Type"]
)


# Register API routers
app.add_middleware(BodyLimit)
@app.exception_handler(RequestValidationError)
async def invalid(request:Request,exc:RequestValidationError):
    return JSONResponse({"detail":"Invalid request","fields":[list(e["loc"][:2]) for e in exc.errors()[:10]]},422)

app.include_router(auth_router,prefix=API_PREFIX)
app.include_router(health_router, prefix=API_PREFIX)
app.include_router(complaint_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
app.include_router(upload_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
app.include_router(indicator_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
app.include_router(correlation_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])


@app.get("/", tags=["System"])
def home():

    return {
        "status": "running",
        "project": PROJECT_NAME,
        "version": PROJECT_VERSION,
        "documentation": "/docs"
    }
from app.agents.website import router as website_router
app.include_router(website_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.agents.domain import router as domain_router
app.include_router(domain_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.agents.payment import router as payment_router
app.include_router(payment_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.agents.context import router as context_router
app.include_router(context_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.api.investigations import router as investigations_router
app.include_router(investigations_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.agents.risk import router as risk_router
app.include_router(risk_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.api.artifacts import router as artifacts_router
app.include_router(artifacts_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.api.reports import router as reports_router
app.include_router(reports_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.api.review import router as review_router
app.include_router(review_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
from app.api.dashboard import router as dashboard_router
app.include_router(dashboard_router, prefix=API_PREFIX, dependencies=[Depends(authorize)])
