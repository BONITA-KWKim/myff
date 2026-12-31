from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, MetaData, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# Supabase가 외부에 공개하지 않는 스키마. 브라우저에 공개된 키로는 접근할 수 없다.
SCHEMA = "app"


class Base(DeclarativeBase):
    metadata = MetaData(
        schema=SCHEMA,
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        },
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (UniqueConstraint("user_id", "language_code"),)

    language_code: Mapped[str]  # 예: es-ES
    tts_voice: Mapped[str] = mapped_column(default="Kore")  # Chirp 3 HD 목소리 이름
    hidden: Mapped[bool] = mapped_column(default=False)  # 단어장 목록에서 숨긴다


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (UniqueConstraint("user_id"),)

    course_id: Mapped[UUID | None] = mapped_column(ForeignKey(Course.id))  # 지금 배우는 언어
    timezone: Mapped[str] = mapped_column(default="Asia/Seoul")
    daily_new_limit: Mapped[int] = mapped_column(default=10)
    daily_review_limit: Mapped[int] = mapped_column(default=100)
    day_start_hour: Mapped[int] = mapped_column(default=4)

    course: Mapped[Course | None] = relationship(lazy="joined")


class Word(Base):
    __tablename__ = "words"
    __table_args__ = (UniqueConstraint("course_id", "lemma"),)

    course_id: Mapped[UUID] = mapped_column(ForeignKey(Course.id))
    lemma: Mapped[str]
    # candidate·known(이미 아는 단어)·learning·graduated·removed
    status: Mapped[str] = mapped_column(default="candidate")
    source: Mapped[str]  # manual·text·frequency
    freq_rank: Mapped[int | None]
    sentence: Mapped[str] = mapped_column(default="")  # 넣은 글에서 이 단어가 처음 나온 문장

    course: Mapped[Course] = relationship()
    senses: Mapped[list[Sense]] = relationship(back_populates="word")


class Sense(Base):
    __tablename__ = "senses"

    word_id: Mapped[UUID] = mapped_column(ForeignKey(Word.id), index=True)
    part_of_speech: Mapped[str] = mapped_column(default="")
    definition_target: Mapped[str]
    meaning_ko: Mapped[str]
    domain: Mapped[str | None]  # 비어 있으면 일반 뜻

    word: Mapped[Word] = relationship(back_populates="senses", lazy="joined")
    cards: Mapped[list[Card]] = relationship(back_populates="sense")


class Media(Base):
    __tablename__ = "media"
    __table_args__ = (UniqueConstraint("user_id", "cache_key"),)

    kind: Mapped[str]  # audio·image
    storage_path: Mapped[str | None]  # 우리 저장소에 있는 파일
    source_url: Mapped[str | None]  # 주소만 저장하는 Pexels 이미지
    attribution: Mapped[str | None]
    cache_key: Mapped[str | None]
    char_count: Mapped[int] = mapped_column(default=0)


class Card(Base):
    __tablename__ = "cards"

    sense_id: Mapped[UUID] = mapped_column(ForeignKey(Sense.id), index=True)
    front_parts: Mapped[list[str]] = mapped_column(ARRAY(String))
    back_parts: Mapped[list[str]] = mapped_column(ARRAY(String))
    # 먼저 DB를 바꿔도 배포된 앱이 계속 읽도록 칸 이름은 그대로 둔다.
    cloze_front: Mapped[str] = mapped_column("front", default="")
    shown_word: Mapped[str] = mapped_column("back")
    cloze_other: Mapped[str] = mapped_column(default="")
    sentence: Mapped[str] = mapped_column(default="")
    personal_note: Mapped[str] = mapped_column(default="")
    image_media_id: Mapped[UUID | None] = mapped_column(ForeignKey(Media.id))
    word_audio_id: Mapped[UUID | None] = mapped_column(ForeignKey(Media.id))
    sentence_audio_id: Mapped[UUID | None] = mapped_column(ForeignKey(Media.id))
    status: Mapped[str] = mapped_column(default="new")  # new·active·graduated·rework·removed
    level: Mapped[int] = mapped_column(default=1)
    due_on: Mapped[date | None]
    lapses: Mapped[int] = mapped_column(default=0)

    # DB를 오가는 횟수를 줄이려고 카드에 딸린 것을 한 번에 읽는다.
    sense: Mapped[Sense] = relationship(back_populates="cards", lazy="joined")
    image: Mapped[Media | None] = relationship(foreign_keys=image_media_id, lazy="joined")
    word_audio: Mapped[Media | None] = relationship(foreign_keys=word_audio_id, lazy="joined")
    sentence_audio: Mapped[Media | None] = relationship(
        foreign_keys=sentence_audio_id, lazy="joined"
    )


class ReviewLog(Base):
    """답은 고치지 않고 되돌렸는지만 표시한다. id는 브라우저가 만들어 보내 중복 기록을 막는다."""

    __tablename__ = "review_logs"

    card_id: Mapped[UUID] = mapped_column(ForeignKey(Card.id), index=True)
    answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    correct: Mapped[bool]
    used_korean: Mapped[bool]
    level_before: Mapped[int]
    level_after: Mapped[int]
    undone: Mapped[bool] = mapped_column(default=False)  # 되돌린 답은 세지 않는다.
