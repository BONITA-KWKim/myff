import logging
from typing import Annotated
from uuid import uuid4

import httpx
from fastapi import APIRouter, HTTPException, Query, UploadFile
from sqlalchemy import select

from app.core.auth import UserId
from app.core.config import settings
from app.core.db import Db
from app.core.profile import CurrentCourse
from app.models import Card, Media
from app.schemas import AudioIn, CardOut, ImageCandidate, ImageOut, Voice, VoiceSample
from app.services import images, storage, tts
from app.services.cards import cards_out

# Vercel이 4.5MB가 넘는 요청을 막으므로, 화면은 더 큰 사진을 줄여서 보낸다.
MAX_UPLOAD = 4 * 1024 * 1024

router = APIRouter()


@router.post("/audio")
def create_audio(body: AudioIn, db: Db, user_id: UserId) -> CardOut:
    card = db.scalar(select(Card).where(Card.id == body.card_id, Card.user_id == user_id))
    if card is None:
        raise HTTPException(404, "카드를 찾을 수 없습니다.")
    if not settings.tts_enabled:
        raise HTTPException(503, "음성 기능이 꺼져 있습니다.")
    tts.attach_audio(db, card)
    if not all(getattr(card, name) for name in tts.texts(card)):
        raise HTTPException(502, "음성을 만들지 못했습니다.")
    return cards_out([card])[0]


@router.get("/voices/{voice}")
def voice_sample(voice: Voice, db: Db, user_id: UserId) -> VoiceSample:
    if not settings.tts_enabled:
        raise HTTPException(503, "음성 기능이 꺼져 있습니다.")
    failed = "음성을 만들지 못했습니다."
    try:
        media = tts.sample(db, user_id, voice)
    except Exception as e:
        logging.getLogger(__name__).exception(failed)
        raise HTTPException(502, failed) from e
    if media is None:
        raise HTTPException(502, failed)
    path = media.storage_path
    return VoiceSample(url=storage.signed_urls([path])[path])


@router.get("/images/search")
def search_images(
    q: Annotated[str, Query(min_length=1, max_length=100)], course: CurrentCourse
) -> list[ImageCandidate]:
    if not settings.pexels_api_key:
        raise HTTPException(503, "이미지 검색이 설정되지 않았습니다.")
    try:
        return images.search(q, course.language_code)
    except (httpx.HTTPError, ValueError, KeyError) as e:
        logging.getLogger(__name__).exception("Pexels 검색에 실패했습니다.")
        raise HTTPException(502, "이미지를 검색하지 못했습니다.") from e


@router.post("/images", status_code=201)
def upload_image(file: UploadFile, db: Db, user_id: UserId) -> ImageOut:
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "이미지는 4MB까지 올릴 수 있습니다.")
    try:
        small = images.shrink(data)
    except ValueError as e:
        raise HTTPException(415, "JPEG, PNG, WebP, HEIC 이미지만 올릴 수 있습니다.") from e
    path = f"images/{uuid4()}.webp"
    storage.save(path, small, "image/webp")
    media = Media(user_id=user_id, kind="image", storage_path=path)
    db.add(media)
    db.commit()
    return ImageOut(id=media.id, url=storage.signed_urls([path])[path])


@router.post("/images/pexels", status_code=201)
def choose_pexels_image(body: ImageCandidate, db: Db, user_id: UserId) -> ImageOut:
    media = Media(
        user_id=user_id, kind="image", source_url=body.source_url, attribution=body.attribution
    )
    db.add(media)
    db.commit()
    return ImageOut(id=media.id, url=body.source_url)
