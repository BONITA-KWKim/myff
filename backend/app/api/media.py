from fastapi import APIRouter, HTTPException, UploadFile

from app.core.auth import UserId
from app.core.db import Db
from app.core.profile import CurrentCourse
from app.schemas import AudioIn, CardOut, ImageCandidate, ImageOut

router = APIRouter()


@router.post("/audio")
def create_audio(body: AudioIn, db: Db, user_id: UserId) -> CardOut:
    raise HTTPException(501)


@router.get("/images/search")
def search_images(q: str, course: CurrentCourse) -> list[ImageCandidate]:
    raise HTTPException(501)


@router.post("/images", status_code=201)
def upload_image(file: UploadFile, db: Db, user_id: UserId) -> ImageOut:
    raise HTTPException(501)


@router.post("/images/pexels", status_code=201)
def choose_pexels_image(body: ImageCandidate, db: Db, user_id: UserId) -> ImageOut:
    raise HTTPException(501)
