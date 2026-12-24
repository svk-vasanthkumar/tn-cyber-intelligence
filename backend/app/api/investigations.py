from datetime import datetime
from fastapi import APIRouter,BackgroundTasks,Depends,HTTPException
from sqlalchemy import select,update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from pydantic import BaseModel,Field,ConfigDict
from app.core.database import get_db
from app.models import Complaint
from app.models.workflow import Case,Step
from app.services.workflow import run

router=APIRouter(prefix="/investigations",tags=["Investigations"])
class Start(BaseModel):
    model_config=ConfigDict(extra="forbid")
    complaint_id:int=Field(gt=0)
    request_key:str|None=Field(None,min_length=8,max_length=100)

class Status(BaseModel):
    model_config=ConfigDict(from_attributes=True)
    id:str
    complaint_id:int
    status:str
    review_status:str
    created_at:datetime
    updated_at:datetime

class Execution(BaseModel):
    model_config=ConfigDict(from_attributes=True)
    name:str
    status:str
    started_at:datetime
    attempts:int
    elapsed_ms:int|None

def find(db:Session,uid:str)->Case:
    row=db.get(Case,uid)
    if not row:
        raise HTTPException(404,"Investigation not found")
    return row

@router.post("",status_code=202)
def start(data:Start,tasks:BackgroundTasks,db:Session=Depends(get_db))->Status:
    if not db.get(Complaint,data.complaint_id):
        raise HTTPException(404,"Complaint not found")
    row=Case(**data.model_dump())
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        row=db.scalar(select(Case).filter_by(request_key=data.request_key))
        if not row or row.complaint_id!=data.complaint_id:
            raise HTTPException(409,"Request key conflict")
    else:
        tasks.add_task(run,row.id)
    return Status.model_validate(row)

@router.get("/{uid}")
def status(uid:str,db:Session=Depends(get_db))->Status:
    return Status.model_validate(find(db,uid))

@router.get("/{uid}/agents")
def agents(uid:str,db:Session=Depends(get_db))->list[Execution]:
    find(db,uid)
    return [Execution.model_validate(s) for s in db.scalars(select(Step).filter_by(case_id=uid).order_by(Step.id))]

@router.get("/{uid}/results")
def results(uid:str,db:Session=Depends(get_db))->dict:
    case=find(db,uid)
    if case.status not in ("completed","partial"):
        raise HTTPException(409,"No completed result")
    return case.result

@router.post("/{uid}/cancel")
def cancel(uid:str,db:Session=Depends(get_db))->Status:
    find(db,uid)
    if not db.execute(update(Case).where(Case.id==uid,Case.status.in_(["running","queued"])).values(status="cancelled")).rowcount:
        raise HTTPException(409,"Already ended")
    db.commit()
    return status(uid,db)
