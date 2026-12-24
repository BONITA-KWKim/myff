from uuid import UUID

from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile, today_for
from app.models import Card, Media, Sense, Word
from app.schemas import CardCreate, CardDraft, CardOut, CardStatus, CardUpdate, DraftIn
from app.services import ai, tts, words
from app.services.cards import cards_out, remove_if_unused

router = APIRouter()


def _check_image(db: Session, media_id: UUID, user_id: UUID) -> None:
    media = db.get(Media, media_id)
    if not media or media.user_id != user_id or media.kind != "image":
        raise HTTPException(404, "이미지를 찾을 수 없습니다.")


def _my_card(db: Session, card_id: UUID, user_id: UUID) -> Card:
    card = db.scalar(select(Card).where(Card.id == card_id, Card.user_id == user_id))
    if card is None:
        raise HTTPException(404, "카드를 찾을 수 없습니다.")
    return card


@router.post("/cards/draft")
def draft_card(body: DraftIn, course: CurrentCourse) -> CardDraft:
    if not settings.gemini_api_key:
        raise HTTPException(503, "AI 초안 기능이 설정되지 않았습니다.")
    try:
        return ai.draft_senses(body.word, course.language_code)
    except ai.AiError as e:
        raise HTTPException(502, "AI 초안을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.") from e


@router.post("/cards", status_code=201)
def create_cards(body: CardCreate, db: Db, course: CurrentCourse) -> list[CardOut]:
    user_id = course.user_id
    if body.image_media_id:
        _check_image(db, body.image_media_id, user_id)
    word = words.get_or_create(db, course, body.word)
    word.status = "learning"
    sense = Sense(
        user_id=user_id,
        word=word,
        part_of_speech=body.part_of_speech,
        definition_target=body.definition_target,
        meaning_ko=body.meaning_ko,
    )
    cards = [
        Card(
            user_id=user_id,
            sense=sense,
            type=kind,
            front=body.cloze_front if kind == "cloze" else "",
            back=body.cloze_back if kind == "cloze" else body.word,
            personal_note=body.personal_note,
            image_media_id=body.image_media_id,
        )
        for kind in dict.fromkeys(body.types)
    ]
    db.add_all(cards)
    db.commit()
    for card in cards:
        tts.attach_audio(db, card)
    # 음성 id만 바뀐 경우에도 관계를 새로 읽는다.
    db.expire_all()
    return cards_out(cards)


@router.get("/cards")
def list_cards(
    db: Db, course: CurrentCourse, word_id: UUID | None = None, status: CardStatus | None = None
) -> list[CardOut]:
    query = (
        select(Card)
        .join(Card.sense)
        .join(Sense.word)
        .where(Word.course_id == course.id)
        .order_by(Card.created_at, Card.id)
    )
    if word_id:
        query = query.where(Word.id == word_id)
    if status:
        query = query.where(Card.status == status)
    return cards_out(db.scalars(query).all())


@router.get("/cards/{card_id}")
def get_card(card_id: UUID, db: Db, profile: CurrentProfile) -> CardOut:
    return cards_out([_my_card(db, card_id, profile.user_id)])[0]


@router.patch("/cards/{card_id}")
def update_card(card_id: UUID, body: CardUpdate, db: Db, profile: CurrentProfile) -> CardOut:
    card = _my_card(db, card_id, profile.user_id)
    # null은 이미지를 뺄 때만 뜻이 있다.
    changes = {
        key: value
        for key, value in body.model_dump(exclude_unset=True).items()
        if value is not None or key == "image_media_id"
    }
    if card.type == "cloze" and "____" not in changes.get("front", card.front):
        raise HTTPException(422, "빈칸 문장에 빈칸(____)을 넣어 주세요.")
    image = changes.get("image_media_id", card.image_media_id)
    definition = changes.get("definition_target", card.sense.definition_target)
    # 설명은 같은 뜻의 카드가 함께 쓰므로 다른 그림 카드의 앞면도 확인한다.
    if not definition and any(
        c.type == "picture" and not (image if c is card else c.image_media_id)
        for c in card.sense.cards
    ):
        raise HTTPException(422, "그림 카드에는 이미지나 설명이 필요합니다.")
    if changes.get("image_media_id"):
        _check_image(db, changes["image_media_id"], profile.user_id)

    old_media = []
    if "image_media_id" in changes and changes["image_media_id"] != card.image_media_id:
        old_media.append(card.image_media_id)
    back_changed = "back" in changes and changes["back"] != card.back
    if back_changed:
        audio = "sentence_audio_id" if card.type == "cloze" else "word_audio_id"
        old_media.append(getattr(card, audio))
        setattr(card, audio, None)

    for key, value in changes.items():
        setattr(card.sense if key in ("definition_target", "meaning_ko") else card, key, value)
    if changes and card.status == "rework":
        card.status, card.level, card.lapses = "active", 1, 0
        card.due_on = today_for(profile)
    db.commit()

    db.expire_all()
    if back_changed:
        tts.attach_audio(db, card)
    for media_id in old_media:
        remove_if_unused(db, media_id)
    db.expire_all()
    return cards_out([card])[0]
