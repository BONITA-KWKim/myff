import logging
from datetime import UTC, datetime
from functools import lru_cache
from hashlib import sha256
from uuid import UUID, uuid4

from google.cloud import texttospeech
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Card, Media
from app.services import sides, storage

# 무료 한도를 넘으면 자동 과금되므로 그 전에 멈춘다.
MONTHLY_CHARS = 900_000
# 목소리를 들어 보는 문장. 학습 언어와 상관없이 영어로 들려준다.
SAMPLE_TEXT = "Hello! This is how your new words and sentences will sound."

log = logging.getLogger(__name__)


@lru_cache
def _client() -> texttospeech.TextToSpeechClient:
    # 키가 없으면 gcloud 로그인이나 서비스 계정으로 인증한다.
    return texttospeech.TextToSpeechClient(client_options={"api_key": settings.tts_api_key or None})


def _synthesize(text: str, language_code: str, voice: str) -> bytes:
    return (
        _client()
        .synthesize_speech(
            input=texttospeech.SynthesisInput(text=text),
            voice=texttospeech.VoiceSelectionParams(language_code=language_code, name=voice),
            audio_config=texttospeech.AudioConfig(audio_encoding=texttospeech.AudioEncoding.MP3),
            timeout=10,
        )
        .audio_content
    )


def _media(db: Session, user_id: UUID, language_code: str, voice: str, text: str) -> Media | None:
    key = sha256(f"{language_code}|{voice}|{text}".encode()).hexdigest()
    mine = Media.user_id == user_id
    if media := db.scalar(select(Media).where(mine, Media.cache_key == key)):
        return media
    month = datetime.now(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    used = db.scalar(select(func.sum(Media.char_count)).where(mine, Media.created_at >= month))
    if (used or 0) + len(text) > MONTHLY_CHARS:
        log.warning("이번 달 TTS 한도에 이르러 음성을 만들지 않습니다.")
        return None
    path = f"audio/{uuid4()}.mp3"
    name = f"{language_code}-Chirp3-HD-{voice}"
    storage.save(path, _synthesize(text, language_code, name), "audio/mpeg")
    media = Media(
        user_id=user_id, kind="audio", storage_path=path, cache_key=key, char_count=len(text)
    )
    db.add(media)
    return media


def sample(db: Session, user_id: UUID, voice: str) -> Media | None:
    """목소리 샘플. 처음 들을 때 한 번 만들어 저장한다. 월 한도에 이르면 None."""
    if media := _media(db, user_id, "en-US", voice, SAMPLE_TEXT):
        db.commit()
    return media


def texts(card: Card) -> dict[str, str]:
    """이 카드에 필요한 음성과 그 글."""
    needed = {"word_audio": card.shown_word}
    if card.sentence and sides.SENTENCE_PARTS & {*card.front_parts, *card.back_parts}:
        needed["sentence_audio"] = card.sentence
    return needed


def attach_audio(db: Session, card: Card) -> None:
    """비어 있는 음성만 채우고 저장한다. 실패해도 예외를 내지 않고 비워 둔다."""
    if not settings.tts_enabled:
        return
    # 실패해서 되돌려도 호출한 쪽의 변경은 남도록 먼저 저장한다.
    db.commit()
    course = card.sense.word.course
    for name, text in texts(card).items():
        if getattr(card, name):
            continue
        try:
            if media := _media(db, card.user_id, course.language_code, course.tts_voice, text):
                setattr(card, name, media)
                db.commit()
        except Exception:
            db.rollback()
            log.exception("음성을 만들지 못했습니다.")
