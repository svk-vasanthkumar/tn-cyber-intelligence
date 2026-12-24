from collections import deque
from datetime import UTC,datetime,timedelta
from hashlib import sha256
import os,secrets,threading,time
from typing import Literal,Annotated
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError,InvalidHashError
from fastapi import APIRouter,Depends,HTTPException,Request
from fastapi.security import HTTPAuthorizationCredentials,HTTPBearer
from pydantic import BaseModel,Field,SecretStr
from sqlalchemy import select,delete
from sqlalchemy.orm import Session
from starlette.responses import JSONResponse
from app.core.database import get_db
from app.models.workflow import Officer,Token,Audit,now

Role=Literal["administrator","investigator","reviewer","analyst"]
Username=Annotated[str,Field(pattern=r"^[A-Za-z0-9_.-]{3,64}$")]
hasher=PasswordHasher()
dummy=hasher.hash(secrets.token_hex(24))
ttl=int(os.getenv("TN_TOKEN_MINUTES","60"))
if not 1<=ttl<=1440:
    raise ValueError("TN_TOKEN_MINUTES out of range")
bearer=HTTPBearer(auto_error=False)
router=APIRouter(prefix="/auth",tags=["Officers"])
lock=threading.Lock()
attempts:dict[str,deque]={}

class Credentials(BaseModel):
    username:Username
    password:SecretStr=Field(min_length=1,max_length=256)

class NewOfficer(Credentials):
    role:Role
    password:SecretStr=Field(min_length=14,max_length=256)

class SessionInfo(BaseModel):
    access_token:str
    token_type:str="bearer"
    expires_at:datetime
    role:Role

def enroll(db:Session,data:NewOfficer,actor:str)->None:
    from sqlalchemy.exc import IntegrityError
    if len(data.password.get_secret_value().strip())<14:
        raise HTTPException(422,"Choose a longer passphrase")
    db.add(Officer(username=data.username,role=data.role,password_hash=hasher.hash(data.password.get_secret_value())))
    db.add(Audit(actor=actor,action="create_"+data.role,target=data.username))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Officer already exists") from None

def digest(raw:str)->str:
    return sha256(raw.encode()).hexdigest()

@router.post("/login")
def login(data:Credentials,request:Request,db:Session=Depends(get_db))->SessionInfo:
    host=request.client.host if request.client else "local"
    with lock:
        bucket=attempts.setdefault(host,deque())
        current=time.monotonic()
        while bucket and current-bucket[0]>60:
            bucket.popleft()
        if len(bucket)>=15:
            raise HTTPException(429,"Try again later")
        bucket.append(current)
    officer=db.get(Officer,data.username)
    try:
        ok=hasher.verify(officer.password_hash if officer else dummy,data.password.get_secret_value())
    except (VerificationError,InvalidHashError):
        ok=False
    if not ok or not officer or not officer.active:
        db.add(Audit(actor="anonymous",action="login_failed",target="auth"))
        db.commit()
        raise HTTPException(401,"Invalid credentials")
    token=secrets.token_urlsafe(32)
    expiry=now()+timedelta(minutes=ttl)
    db.execute(delete(Token).where(Token.expires_at<=now()))
    db.add(Token(digest=digest(token),username=officer.username,expires_at=expiry))
    db.add(Audit(actor=officer.username,action="login",target="auth"))
    db.commit()
    return SessionInfo(access_token=token,role=officer.role,expires_at=expiry)

def authorize(request:Request,credentials:HTTPAuthorizationCredentials|None=Depends(bearer),db:Session=Depends(get_db))->Officer:
    key=digest(credentials.credentials) if credentials else None
    officer=db.scalar(select(Officer).join(Token).where(Token.digest==key,Token.expires_at>now(),Officer.active.is_(True))) if key else None
    if not officer:
        raise HTTPException(401,"Sign in required",headers={"WWW-Authenticate":"Bearer"})
    request.state.actor=officer.username
    request.state.role=officer.role
    request.state.key=key
    endpoint=request.scope["endpoint"].__name__
    allowed={"administrator"}
    if endpoint=="review":
        allowed.add("reviewer")
    elif endpoint not in ("create_officer","audit_list"):
        if request.method=="GET" or endpoint=="logout":
            allowed.update(("investigator","reviewer","analyst"))
        else:
            allowed.add("investigator")
    if officer.role not in allowed:
        db.add(Audit(actor=officer.username,action="denied",target=endpoint))
        db.commit()
        raise HTTPException(403,"Role not permitted")
    if request.method!="GET" or endpoint in ("results","complaint_details","list_complaints"):
        db.add(Audit(actor=officer.username,action="access",target=endpoint))
        db.commit()
    return officer

@router.post("/officers",status_code=201)
def create_officer(data:NewOfficer,actor:Officer=Depends(authorize),db:Session=Depends(get_db))->dict[str,str]:
    enroll(db,data,actor.username)
    return {"username":data.username,"role":data.role}

@router.post("/logout")
def logout(request:Request,actor:Officer=Depends(authorize),db:Session=Depends(get_db))->dict[str,bool]:
    db.execute(delete(Token).where(Token.digest==request.state.key))
    db.commit()
    return {"revoked":True}

class BodyLimit:
    def __init__(self,app):
        self.app=app
    async def __call__(self,scope,receive,send):
        if scope["type"]!="http":
            return await self.app(scope,receive,send)
        async def secure(message):
            if message["type"]=="http.response.start":
                message["headers"].append((b"cache-control",b"no-store"))
                message["headers"].append((b"x-content-type-options",b"nosniff"))
            await send(message)
        chunks=[]
        size=0
        while True:
            event=await receive()
            if event["type"]=="http.disconnect":
                return
            size+=len(event.get("body",b""))
            if size>6*1024*1024:
                return await JSONResponse({"detail":"Body too large"},413)(scope,receive,secure)
            chunks.append(event["body"])
            if not event.get("more_body"):
                break
        body=b"".join(chunks)
        async def replay():
            nonlocal body
            if body is None:
                return await receive()
            first,body=body,None
            return {"type":"http.request","body":first,"more_body":False}
        await self.app(scope,replay,secure)
