from uuid import UUID

from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile, today_for
from app.models import Card, Course, Media, Sense, Word
from app.schemas import CardCreate, CardDraft, CardOut, CardStatus, CardUpdate, DraftIn
from app.services import ai, sides, tts, words
from app.services.cards import cards_out, remove_if_unused, settle_word

router = APIRouter()

# 같은 뜻의 카드가 함께 쓰는 항목
SHARED = ("definition_target", "meaning_ko")


def _check_image(db: Session, media_id: UUID, user_id: UUID) -> None:
    media = db.get(Media, media_id)
    if not media or media.user_id != user_id or media.kind != "image":
        raise HTTPException(404, "이미지를 찾을 수 없습니다.")


def _my_card(db: Session, card_id: UUID, user_id: UUID) -> Card:
    card = db.scalar(select(Card).where(Card.id == card_id, Card.user_id == user_id))
    if card is None or card.status == "removed":
        raise HTTPException(404, "카드를 찾을 수 없습니다.")
    return card


def _problem(card: Card, changes: dict) -> str | None:
    """changes를 반영한 카드를 저장할 수 없으면 그 까닭을 돌려준다."""

    def value(name: str, source: object = card):
        return changes.get(name, getattr(source, name))

    return sides.problem(
        value("front_parts"),
        value("back_parts"),
        cloze_front=value("cloze_front"),
        cloze_other=value("cloze_other"),
        sentence=value("sentence"),
        image=value("image_media_id"),
        definition=value("definition_target", card.sense),
        meaning=value("meaning_ko", card.sense),
        note=value("personal_note"),
    )


@router.post("/cards/draft")
def draft_card(body: DraftIn, course: CurrentCourse) -> CardDraft:
    if not settings.gemini_api_key:
        raise HTTPException(503, "AI 초안 기능이 설정되지 않았습니다.")
    try:
        return ai.draft_senses(body.word, course.language_code, body.sentence)
    except ai.AiError as e:
        raise HTTPException(502, "AI 초안을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.") from e


@router.post("/cards", status_code=201)
def create_cards(body: CardCreate, db: Db, course: CurrentCourse) -> list[CardOut]:
    user_id = course.user_id
    # 저장한 뒤에 응답만 끊겨 다시 온 요청이면 이미 만든 카드를 돌려준다.
    made = select(Card).where(Card.sense_id == body.id, Card.user_id == user_id)
    cards = db.scalars(made).all() or _new_cards(db, body, course)
    for card in cards:
        tts.attach_audio(db, card)
    # 음성 id만 바뀐 경우에도 관계를 새로 읽는다.
    db.expire_all()
    return cards_out(cards)


def _new_cards(db: Session, body: CardCreate, course: Course) -> list[Card]:
    user_id = course.user_id
    if body.image_media_id:
        _check_image(db, body.image_media_id, user_id)
    word = words.get_or_create(db, course, body.word)
    word.status = "learning"
    sense = Sense(
        id=body.id,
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
            front_parts=parts.front,
            back_parts=parts.back,
            shown_word=body.word,
            sentence=body.sentence,
            cloze_front=body.cloze_front,
            cloze_other=body.cloze_other,
            personal_note=body.personal_note,
            image_media_id=body.image_media_id,
        )
        for parts in body.cards
    ]
    db.add_all(cards)
    db.commit()
    return cards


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
    query = query.where(Card.status == status if status else Card.status != "removed")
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
    # 설명과 한국어 뜻은 같은 뜻의 카드가 함께 쓰므로, 바뀌면 다른 카드도 확인한다.
    shared = {
        key: value
        for key, value in changes.items()
        if key in SHARED and value != getattr(card.sense, key)
    }
    message = _problem(card, changes)
    for other in card.sense.cards if shared else []:
        if other is not card and other.status != "removed":
            message = message or _problem(other, shared)
    if message:
        raise HTTPException(422, message)
    if changes.get("image_media_id"):
        _check_image(db, changes["image_media_id"], profile.user_id)

    old_media = []
    if "image_media_id" in changes and changes["image_media_id"] != card.image_media_id:
        old_media.append(card.image_media_id)
    changed = {
        key
        for key in ("shown_word", "sentence", "front_parts", "back_parts")
        if key in changes and changes[key] != getattr(card, key)
    }
    for key, audio in (("shown_word", "word_audio_id"), ("sentence", "sentence_audio_id")):
        if key in changed:
            old_media.append(getattr(card, audio))
            setattr(card, audio, None)

    for key, value in changes.items():
        setattr(card.sense if key in SHARED else card, key, value)
    if changes and card.status == "rework":
        card.status, card.level, card.lapses = "active", 1, 0
        card.due_on = today_for(profile)
    db.commit()

    db.expire_all()
    if changed:
        tts.attach_audio(db, card)
    for media_id in old_media:
        remove_if_unused(db, media_id)
    db.expire_all()
    return cards_out([card])[0]


@router.delete("/cards/{card_id}")
def remove_card(card_id: UUID, db: Db, profile: CurrentProfile) -> None:
    """복습 기록은 지우지 않으므로 카드도 남기고 상태만 바꾼다."""
    card = _my_card(db, card_id, profile.user_id)
    card.status, card.due_on = "removed", None
    settle_word(db, card.sense.word)
    db.commit()
