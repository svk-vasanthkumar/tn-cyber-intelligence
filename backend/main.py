
from contextlib import asynccontextmanager
from app.api.complaints import router as complaint_router
from fastapi import FastAPI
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


# Application startup and shutdown
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create required storage directories
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)

    # Initialise database tables
    Base.metadata.create_all(bind=engine)

    yield

    # Release database connections on shutdown
    engine.dispose()


# Initialise FastAPI application
app = FastAPI(
    title=PROJECT_NAME,
    description="AI-Powered Cyber Patrolling & Digital Intelligence",
    version=PROJECT_VERSION,
    lifespan=lifespan
)


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"]
)


# Register API routes
app.include_router(health_router, prefix=API_PREFIX)
app.include_router(health_router, prefix=API_PREFIX)
app.include_router(complaint_router, prefix=API_PREFIX)


# Root endpoint
@app.get("/", tags=["System"])
def home():
    return {
        "status": "running",
        "project": PROJECT_NAME,
        "version": PROJECT_VERSION,
        "documentation": "/docs"
    }
