import re
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.services import sides

# 카드의 앞면이나 뒷면에 놓는 조각
CardPart = Literal[
    "word", "audio", "image", "definition", "meaning",
    "cloze",  # 빈칸 문장
    "cloze_other",  # 같은 문장의 다른 빈칸
    "gap",  # 단어를 뺀 문장. 빈칸 자리를 보여 주지 않는다.
    "sentence", "note",
]  # fmt: skip
CardStatus = Literal["new", "active", "graduated", "rework", "removed"]
WordStatus = Literal["candidate", "known", "learning", "graduated"]
WordSource = Literal["frequency", "text", "manual"]

# 단어 처리(wordfreq·simplemma)와 음성(Chirp 3 HD)이 모두 되는 언어만 고를 수 있다.
LanguageCode = Literal[
    "en-US", "en-GB", "es-ES", "es-US", "fr-FR", "de-DE", "it-IT", "pt-BR",
    "nl-NL", "pl-PL", "ru-RU", "sv-SE", "tr-TR", "id-ID", "ja-JP", "cmn-CN",
]  # fmt: skip
Voice = Literal["Aoede", "Charon", "Fenrir", "Kore", "Leda", "Orus", "Puck", "Zephyr"]

Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
Term = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Parts = Annotated[list[CardPart], Field(min_length=1)]


class CardOut(BaseModel):
    id: UUID
    front_parts: list[CardPart]
    back_parts: list[CardPart]
    status: CardStatus
    level: int
    due_on: date | None
    word: str
    part_of_speech: str
    definition_target: str
    meaning_ko: str
    shown_word: str  # 카드에 보이는 표기. 관사 따위를 붙일 수 있다.
    cloze_front: str
    cloze_other: str
    sentence: str
    personal_note: str
    image_media_id: UUID | None
    image_url: str | None
    image_attribution: str | None
    word_audio_url: str | None
    sentence_audio_url: str | None


class TodayOut(BaseModel):
    date: date
    reviews: list[CardOut]
    new_cards: list[CardOut]
    overdue_count: int  # 어제 이전에 봤어야 할 카드. 0이 아니면 새 카드를 열지 않는다.
    rework_count: int


class CourseOut(BaseModel):
    language_code: LanguageCode
    hidden: bool


class CourseUpdate(BaseModel):
    hidden: bool


class LevelAccuracy(BaseModel):
    """한 칸의 간격만큼 쉰 카드에 답한 수. 되돌린 답은 세지 않는다."""

    level: int
    correct: int
    korean: int  # 한국어를 먼저 보고 맞힌 답. 맞음과 틀림 어느 쪽도 아니다.
    wrong: int


class StatsOut(BaseModel):
    levels: list[int]  # 1~7칸의 카드 수. 아직 안 본 새 카드는 1칸에 넣는다.
    upcoming: list[int]  # 내일부터 13일 동안 날마다 복습할 카드 수
    history: list[int]  # 오늘까지 84일 동안 날마다 답한 수. 모든 언어를 합친다.
    graduated_words: int
    accuracy: list[LevelAccuracy]  # 2~7칸의 최근 30일. 1칸은 기억을 재는 답이 아니라서 뺀다.


class ReviewIn(BaseModel):
    id: UUID  # 브라우저가 만든다
    card_id: UUID
    correct: bool
    used_korean: bool


class ReviewOut(BaseModel):
    card_id: UUID
    status: CardStatus
    level: int
    due_on: date | None


class DraftIn(BaseModel):
    word: Term
    sentence: Text = ""  # 단어를 만난 문장. 있으면 그 문장의 뜻을 먼저 받는다.


def _has_blank(text: str) -> str:
    if sides.BLANK not in text:
        raise ValueError(f"빈칸 문장에 빈칸({sides.BLANK})을 넣어 주세요.")
    return text


def _is_korean(text: str) -> str:
    # AI가 가끔 그리스 문자나 한자로 답한다. "CD"처럼 영문 그대로인 뜻은 받는다.
    if not re.search("[가-힣]", text) and not text.isascii():
        raise ValueError("한국어 뜻을 한글로 써 주세요.")
    return text


class DraftSense(BaseModel):
    part_of_speech: str
    definition_target: str
    meaning_ko: Annotated[str, AfterValidator(_is_korean)]
    sentence: str
    cloze_front: Annotated[str, AfterValidator(_has_blank)]
    cloze_other: str  # 빈칸이 빠졌으면 화면에서 직접 고른다.
    image_query: str


class CardDraft(BaseModel):
    senses: list[DraftSense] = Field(min_length=1, max_length=5)


class CardSides(BaseModel):
    front: Parts
    back: Parts


class CardCreate(BaseModel):
    """같은 내용으로 cards에 적은 조합마다 카드를 한 장씩 만든다."""

    # 화면이 만든다. 같은 id가 다시 오면 카드를 더 만들지 않는다.
    id: UUID = Field(default_factory=uuid4)
    word: Term
    part_of_speech: Text = ""
    definition_target: Text = ""
    meaning_ko: Text = ""
    sentence: Text = ""
    cloze_front: Text = ""
    cloze_other: Text = ""
    personal_note: Text = ""
    image_media_id: UUID | None = None
    cards: list[CardSides] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def check_sides(self):
        for number, card in enumerate(self.cards, 1):
            if message := sides.problem(
                card.front,
                card.back,
                cloze_front=self.cloze_front,
                cloze_other=self.cloze_other,
                sentence=self.sentence,
                image=self.image_media_id,
                definition=self.definition_target,
                meaning=self.meaning_ko,
                note=self.personal_note,
            ):
                raise ValueError(f"{number}번째 카드: {message}")
        return self


class CardUpdate(BaseModel):
    """보낸 항목만 고친다. 설명과 한국어 뜻은 같은 뜻의 카드가 함께 쓴다."""

    front_parts: Parts | None = None
    back_parts: Parts | None = None
    shown_word: Line | None = None
    sentence: Text | None = None
    cloze_front: Text | None = None
    cloze_other: Text | None = None
    personal_note: Text | None = None
    image_media_id: UUID | None = None
    definition_target: Text | None = None
    meaning_ko: Text | None = None


class WordIn(BaseModel):
    lemma: Term


class WordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    lemma: str
    status: WordStatus
    source: WordSource
    freq_rank: int | None
    sentence: str
    # 카드가 있는 단어만 채운다.
    level: int | None = None  # 가장 낮은 카드의 레벨
    meaning_ko: str = ""
    image_url: str | None = None


class KnownIn(BaseModel):
    """이미 아는 단어로 표시하거나(known) 다시 후보로 돌릴(candidate) 단어."""

    known: list[UUID] = Field(default=[], max_length=2000)
    candidate: list[UUID] = Field(default=[], max_length=2000)


class WordSet(BaseModel):
    """단어를 순서대로 60개씩 묶은 것. 글에서 뽑은 단어는 글마다 따로 묶는다."""

    source: WordSource
    added_at: datetime | None  # 글을 넣은 시각. 글에서 뽑은 세트에만 있다.
    offset: int  # 같은 source·added_at의 단어 가운데 이 세트가 시작하는 자리
    statuses: list[WordStatus]


class ImportIn(BaseModel):
    """글에서 단어를 뽑거나(text), 빈도 상위 단어를 가져온다(top_n)."""

    text: str = Field(default="", max_length=100_000)
    top_n: int = Field(default=0, ge=0, le=2000)


class ImportOut(BaseModel):
    added: int


class AudioIn(BaseModel):
    card_id: UUID


class VoiceSample(BaseModel):
    url: str


class ImageCandidate(BaseModel):
    source_url: str = Field(pattern=r"^https://images\.pexels\.com/")
    attribution: str = Field(max_length=300)


class ImageOut(BaseModel):
    id: UUID
    url: str


class SettingsOut(BaseModel):
    language_code: LanguageCode | None  # None이면 아직 학습 언어를 고르지 않은 상태
    tts_voice: Voice
    daily_new_limit: int
    daily_review_limit: int


class SettingsUpdate(BaseModel):
    language_code: LanguageCode | None = None
    tts_voice: Voice | None = None
    daily_new_limit: int | None = Field(default=None, ge=0, le=100)
    daily_review_limit: int | None = Field(default=None, ge=1, le=1000)
