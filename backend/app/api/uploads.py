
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
from app.schemas.upload import UploadPreviewResponse, UploadResponse

from app.services.upload_service import (
    preview_complaint_upload,
    process_complaint_upload,
)


router = APIRouter(
    prefix="/uploads",
    tags=["Uploads"]
)


def _read_upload_bytes(file: UploadFile) -> bytes:
    content = file.file.read(MAX_UPLOAD_SIZE + 1)
    if len(content) > MAX_UPLOAD_SIZE:
        raise HTTPException(
            status_code=413,
            detail="File exceeds the 5 MB size limit"
        )
    return content


@router.post(
    "/complaints/preview",
    response_model=UploadPreviewResponse
)
def preview_complaints(
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    try:
        content = _read_upload_bytes(file)
        return preview_complaint_upload(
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


@router.post(
    "/complaints",
    response_model=UploadResponse
)
def upload_complaints(
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    try:
        content = _read_upload_bytes(file)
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
