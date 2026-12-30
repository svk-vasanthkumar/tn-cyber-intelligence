import os
import secrets
import threading
import time
from collections import deque
from datetime import datetime, timedelta
from hashlib import sha256
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session
from starlette.responses import JSONResponse

from app.core.database import get_db
from app.models.workflow import Audit, Officer, Token, now

Role = Literal["administrator", "investigator", "reviewer", "analyst"]
Username = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.-]{3,64}$")]
hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_hex(24))
ttl = int(os.getenv("TN_TOKEN_MINUTES", "60"))
if not 1 <= ttl <= 1440:
    raise ValueError("TN_TOKEN_MINUTES out of range")
bearer = HTTPBearer(auto_error=False)
router = APIRouter(prefix="/auth", tags=["Officers"])
lock = threading.Lock()
attempts: dict[str, deque] = {}


class Credentials(BaseModel):
    username: Username
    password: SecretStr = Field(min_length=1, max_length=256)


class NewOfficer(Credentials):
    role: Role
    password: SecretStr = Field(min_length=14, max_length=256)


class SessionInfo(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    role: Role


class OfficerSummary(BaseModel):
    username: str
    role: Role
    active: bool
    active_sessions: int = 0


class OfficerListResponse(BaseModel):
    total: int
    active_admins: int
    items: list[OfficerSummary]


class OfficerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Role | None = None
    active: bool | None = None


class PasswordReset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: SecretStr = Field(min_length=14, max_length=256)


class PasswordResetResponse(BaseModel):
    username: str
    sessions_revoked: int


def enroll(db: Session, data: NewOfficer, actor: str) -> None:
    from sqlalchemy.exc import IntegrityError

    if len(data.password.get_secret_value().strip()) < 14:
        raise HTTPException(422, "Choose a longer passphrase")
    db.add(
        Officer(
            username=data.username,
            role=data.role,
            password_hash=hasher.hash(data.password.get_secret_value()),
        )
    )
    db.add(Audit(actor=actor, action="create_" + data.role, target=data.username))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Officer already exists") from None


def digest(raw: str) -> str:
    return sha256(raw.encode()).hexdigest()


@router.post("/login")
def login(
    data: Credentials, request: Request, db: Session = Depends(get_db)
) -> SessionInfo:
    host = request.client.host if request.client else "local"
    with lock:
        current = time.monotonic()
        if len(attempts) > 256:
            stale = [k for k, v in attempts.items() if not v or current - v[-1] > 60]
            for k in stale:
                attempts.pop(k, None)
        bucket = attempts.setdefault(host, deque())
        while bucket and current - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= 15:
            raise HTTPException(429, "Try again later")
        bucket.append(current)
    officer = db.get(Officer, data.username)
    try:
        ok = hasher.verify(
            officer.password_hash if officer else dummy,
            data.password.get_secret_value(),
        )
    except (VerificationError, InvalidHashError):
        ok = False
    if not ok or not officer or not officer.active:
        db.add(Audit(actor="anonymous", action="login_failed", target="auth"))
        db.commit()
        raise HTTPException(401, "Invalid credentials")
    token = secrets.token_urlsafe(32)
    expiry = now() + timedelta(minutes=ttl)
    db.execute(delete(Token).where(Token.expires_at <= now()))
    db.add(Token(digest=digest(token), username=officer.username, expires_at=expiry))
    db.add(Audit(actor=officer.username, action="login", target="auth"))
    db.commit()
    return SessionInfo(access_token=token, role=officer.role, expires_at=expiry)


def access(*roles: Role):
    """Declare exceptions to the default read and investigation permissions."""

    def decorate(fn):
        fn.permitted_roles = frozenset(roles)
        return fn

    return decorate


def authorize(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Officer:
    key = digest(credentials.credentials) if credentials else None
    officer = (
        db.scalar(
            select(Officer)
            .join(Token)
            .where(
                Token.digest == key, Token.expires_at > now(), Officer.active.is_(True)
            )
        )
        if key
        else None
    )
    if not officer:
        raise HTTPException(
            401, "Sign in required", headers={"WWW-Authenticate": "Bearer"}
        )
    request.state.actor = officer.username
    request.state.role = officer.role
    request.state.key = key
    endpoint_obj = request.scope.get("endpoint")
    endpoint = getattr(endpoint_obj, "__name__", str(endpoint_obj))
    allowed = {"administrator"}
    default_roles = (
        ("investigator", "reviewer", "analyst")
        if request.method == "GET"
        else ("investigator",)
    )
    allowed.update(getattr(request.scope["endpoint"], "permitted_roles", default_roles))
    if officer.role not in allowed:
        db.add(Audit(actor=officer.username, action="denied", target=endpoint))
        db.commit()
        raise HTTPException(403, "Role not permitted")
    if request.method != "GET" or endpoint in (
        "results",
        "complaint_details",
        "list_complaints",
        "list_indicators",
        "shared_indicators",
        "relationship_graph",
        "complaint_clusters",
    ):
        db.add(Audit(actor=officer.username, action="access", target=endpoint))
        db.commit()
    return officer


def _active_session_counts(db: Session, usernames: list[str]) -> dict[str, int]:
    if not usernames:
        return {}
    rows = db.execute(
        select(Token.username, func.count())
        .where(Token.username.in_(usernames), Token.expires_at > now())
        .group_by(Token.username)
    ).all()
    return {name: int(cnt) for name, cnt in rows}


def _count_active_admins(db: Session) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(Officer)
            .where(Officer.role == "administrator", Officer.active.is_(True))
        )
        or 0
    )


def _to_officer_summary(officer: Officer, counts: dict[str, int]) -> OfficerSummary:
    return OfficerSummary(
        username=officer.username,
        role=officer.role,
        active=bool(officer.active),
        active_sessions=counts.get(officer.username, 0),
    )


@router.get("/officers", response_model=OfficerListResponse)
@access()
def list_officers(
    q: str | None = Query(default=None, max_length=64),
    role: Role | None = None,
    active: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    actor: Officer = Depends(authorize),
    db: Session = Depends(get_db),
) -> OfficerListResponse:
    filters = []
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(func.lower(Officer.username).like(pattern))
    if role is not None:
        filters.append(Officer.role == role)
    if active is not None:
        filters.append(Officer.active.is_(active))
    total = int(
        db.scalar(select(func.count()).select_from(Officer).where(*filters)) or 0
    )
    officers = list(
        db.scalars(
            select(Officer)
            .where(*filters)
            .order_by(Officer.username.asc())
            .offset(skip)
            .limit(limit)
        ).all()
    )
    counts = _active_session_counts(db, [o.username for o in officers])
    return OfficerListResponse(
        total=total,
        active_admins=_count_active_admins(db),
        items=[_to_officer_summary(o, counts) for o in officers],
    )


@router.get("/officers/{username}", response_model=OfficerSummary)
@access()
def get_officer(
    username: Username,
    actor: Officer = Depends(authorize),
    db: Session = Depends(get_db),
) -> OfficerSummary:
    officer = db.get(Officer, username)
    if not officer:
        raise HTTPException(404, "Officer not found")
    counts = _active_session_counts(db, [officer.username])
    return _to_officer_summary(officer, counts)


@router.patch("/officers/{username}", response_model=OfficerSummary)
@access()
def update_officer(
    username: Username,
    data: OfficerUpdate,
    actor: Officer = Depends(authorize),
    db: Session = Depends(get_db),
) -> OfficerSummary:
    if data.role is None and data.active is None:
        raise HTTPException(422, "Provide a role or status update")
    officer = db.get(Officer, username)
    if not officer:
        raise HTTPException(404, "Officer not found")

    if username == actor.username:
        if data.active is False:
            raise HTTPException(409, "You cannot deactivate your own account")
        if data.role is not None and data.role != "administrator":
            raise HTTPException(409, "You cannot remove your own administrator role")

    removing_admin = (
        officer.role == "administrator"
        and bool(officer.active)
        and (
            data.active is False
            or (data.role is not None and data.role != "administrator")
        )
    )
    if removing_admin and _count_active_admins(db) <= 1:
        raise HTTPException(409, "At least one active administrator account is required")

    revoke_sessions = False
    if data.role is not None and data.role != officer.role:
        officer.role = data.role
        revoke_sessions = True
        db.add(Audit(actor=actor.username, action="update_role_" + data.role, target=username))
    if data.active is not None and data.active != bool(officer.active):
        officer.active = data.active
        if not data.active:
            revoke_sessions = True
        db.add(
            Audit(
                actor=actor.username,
                action="activate_officer" if data.active else "deactivate_officer",
                target=username,
            )
        )
    if revoke_sessions:
        db.execute(delete(Token).where(Token.username == username))
    db.commit()
    db.refresh(officer)
    counts = _active_session_counts(db, [officer.username])
    return _to_officer_summary(officer, counts)


@router.post("/officers/{username}/reset-password", response_model=PasswordResetResponse)
@access()
def reset_officer_password(
    username: Username,
    data: PasswordReset,
    actor: Officer = Depends(authorize),
    db: Session = Depends(get_db),
) -> PasswordResetResponse:
    officer = db.get(Officer, username)
    if not officer:
        raise HTTPException(404, "Officer not found")
    raw_password = data.password.get_secret_value()
    if len(raw_password.strip()) < 14:
        raise HTTPException(422, "Choose a longer passphrase")
    officer.password_hash = hasher.hash(raw_password)
    result = db.execute(delete(Token).where(Token.username == username))
    revoked = int(result.rowcount or 0)
    db.add(Audit(actor=actor.username, action="reset_password", target=username))
    db.commit()
    return PasswordResetResponse(username=username, sessions_revoked=revoked)


@router.post("/officers", status_code=201)
@access()
def create_officer(
    data: NewOfficer, actor: Officer = Depends(authorize), db: Session = Depends(get_db)
) -> dict[str, str]:
    enroll(db, data, actor.username)
    return {"username": data.username, "role": data.role}


@router.post("/logout")
@access("investigator", "reviewer", "analyst")
def logout(
    request: Request, actor: Officer = Depends(authorize), db: Session = Depends(get_db)
) -> dict[str, bool]:
    db.execute(delete(Token).where(Token.digest == request.state.key))
    db.commit()
    return {"revoked": True}


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def secure(message):
            if message["type"] == "http.response.start":
                message["headers"].append((b"cache-control", b"no-store"))
                message["headers"].append((b"x-content-type-options", b"nosniff"))
            await send(message)

        limit = 6 * 1024 * 1024
        for name, value in scope.get("headers", ()):
            if name == b"content-length":
                try:
                    if int(value) > limit:
                        return await JSONResponse({"detail": "Body too large"}, 413)(
                            scope, receive, secure
                        )
                except ValueError:
                    return await JSONResponse({"detail": "Invalid Content-Length"}, 400)(
                        scope, receive, secure
                    )
                break

        chunks = []
        size = 0
        while True:
            event = await receive()
            if event["type"] == "http.disconnect":
                return
            size += len(event.get("body", b""))
            if size > limit:
                return await JSONResponse({"detail": "Body too large"}, 413)(
                    scope, receive, secure
                )
            chunks.append(event["body"])
            if not event.get("more_body"):
                break
        body = b"".join(chunks)

        async def replay():
            nonlocal body
            if body is None:
                return await receive()
            first, body = body, None
            return {"type": "http.request", "body": first, "more_body": False}

        await self.app(scope, replay, secure)
