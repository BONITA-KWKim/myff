from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Card, Media, Sense, Word
from app.schemas import CardOut
from app.services import storage


def cards_out(cards: Sequence[Card]) -> list[CardOut]:
    """카드에 음성·이미지 주소를 붙인다. 파일 주소는 한 번에 모아 만든다."""
    media = [m for c in cards for m in (c.image, c.word_audio, c.sentence_audio) if m]
    urls = storage.signed_urls({m.storage_path for m in media if m.storage_path})

    def url(m: Media | None) -> str | None:
        return m and (m.source_url or urls.get(m.storage_path))

    return [
        CardOut(
            id=c.id,
            front_parts=c.front_parts,
            back_parts=c.back_parts,
            status=c.status,
            level=c.level,
            due_on=c.due_on,
            word=c.sense.word.lemma,
            part_of_speech=c.sense.part_of_speech,
            definition_target=c.sense.definition_target,
            meaning_ko=c.sense.meaning_ko,
            shown_word=c.shown_word,
            cloze_front=c.cloze_front,
            cloze_other=c.cloze_other,
            sentence=c.sentence,
            personal_note=c.personal_note,
            image_media_id=c.image_media_id,
            image_url=url(c.image),
            image_attribution=c.image and c.image.attribution,
            word_audio_url=url(c.word_audio),
            sentence_audio_url=url(c.sentence_audio),
        )
        for c in cards
    ]


def settle_word(db: Session, word: Word) -> None:
    """남은 카드에 맞춰 단어 상태를 정한다. 카드가 졸업하거나 빠진 뒤에 부른다."""
    # 같은 단어의 두 카드가 동시에 바뀌어도 마지막 쪽이 알아채도록 잠근다.
    db.refresh(word, with_for_update=True)
    query = select(Card.status).join(Card.sense).where(Sense.word_id == word.id)
    left = {*db.scalars(query)} - {"removed"}
    word.status = "graduated" if left == {"graduated"} else "learning" if left else "candidate"


def remove_if_unused(db: Session, media_id: UUID | None) -> None:
    """바뀌기 전 음성·이미지를 다른 카드가 쓰지 않으면 지운다. 카드를 저장한 뒤에 부른다."""
    media = media_id and db.get(Media, media_id)
    if not media:
        return
    columns = (Card.image_media_id, Card.word_audio_id, Card.sentence_audio_id)
    if db.scalar(select(Card.id).where(or_(*(c == media.id for c in columns))).limit(1)):
        return
    path = media.storage_path
    if media.char_count:
        # 이번 달 TTS 사용량을 세는 근거라 줄은 남기고 파일만 비운다.
        media.storage_path = media.cache_key = None
    else:
        db.delete(media)
    db.commit()
    if path:
        storage.remove(path)
