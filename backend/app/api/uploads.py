
from fastapi import (
    APIRouter,
    UploadFile,
    File,
    Depends,
    HTTPException
)

from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.config import MAX_UPLOAD_SIZE
from app.schemas.upload import UploadResponse

from app.services.upload_service import (
    process_complaint_upload
)


router = APIRouter(
    prefix="/uploads",
    tags=["Uploads"]
)


@router.post(
    "/complaints",
    response_model=UploadResponse
)
def upload_complaints(
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    try:
        content = file.file.read(MAX_UPLOAD_SIZE + 1)

        if len(content) > MAX_UPLOAD_SIZE:
            raise HTTPException(
                status_code=413,
                detail="File exceeds the 5 MB size limit"
            )

        return process_complaint_upload(
            db=db,
            filename=file.filename or "unknown",
            content=content
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    finally:
        file.file.close()
