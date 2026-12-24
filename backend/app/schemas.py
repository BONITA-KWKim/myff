from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

CardType = Literal["picture", "listening", "cloze"]
CardStatus = Literal["new", "active", "graduated", "rework"]
WordStatus = Literal["candidate", "learning", "graduated"]

# 단어 처리(wordfreq·simplemma)와 음성(Chirp 3 HD)이 모두 되는 언어만 고를 수 있다.
LanguageCode = Literal[
    "en-US", "en-GB", "es-ES", "es-US", "fr-FR", "de-DE", "it-IT", "pt-BR",
    "nl-NL", "pl-PL", "ru-RU", "sv-SE", "tr-TR", "id-ID", "ja-JP", "cmn-CN",
]  # fmt: skip
Voice = Literal["Aoede", "Charon", "Fenrir", "Kore", "Leda", "Orus", "Puck", "Zephyr"]

Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
Term = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class CardOut(BaseModel):
    id: UUID
    type: CardType
    status: CardStatus
    level: int
    due_on: date | None
    lapses: int
    word: str
    part_of_speech: str
    definition_target: str
    meaning_ko: str
    front: str
    back: str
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


def _has_blank(text: str) -> str:
    if "____" not in text:
        raise ValueError("빈칸 문장에 빈칸(____)을 넣어 주세요.")
    return text


class DraftSense(BaseModel):
    part_of_speech: str
    definition_target: str
    meaning_ko: str
    cloze_front: Annotated[str, AfterValidator(_has_blank)]
    cloze_back: str
    image_query: str


class CardDraft(BaseModel):
    senses: list[DraftSense] = Field(min_length=1, max_length=5)


class CardCreate(BaseModel):
    word: Term
    part_of_speech: Text = ""
    definition_target: Text = ""
    meaning_ko: Text = ""
    personal_note: Text = ""
    image_media_id: UUID | None = None
    types: list[CardType] = Field(min_length=1)
    cloze_front: Text = ""
    cloze_back: Text = ""

    @model_validator(mode="after")
    def check_front(self):
        if "cloze" in self.types:
            _has_blank(self.cloze_front)
            if not self.cloze_back:
                raise ValueError("빈칸 카드에는 완성 문장이 필요합니다.")
        if "picture" in self.types and not (self.image_media_id or self.definition_target):
            raise ValueError("그림 카드에는 이미지나 설명이 필요합니다.")
        return self


class CardUpdate(BaseModel):
    """보낸 항목만 고친다. 설명과 한국어 뜻은 같은 뜻의 카드가 함께 쓴다."""

    front: Text | None = None
    back: Line | None = None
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
    source: str
    freq_rank: int | None


class ImportIn(BaseModel):
    """글에서 단어를 뽑거나(text), 빈도 상위 단어를 가져온다(top_n)."""

    text: str = Field(default="", max_length=100_000)
    top_n: int = Field(default=0, ge=0, le=2000)


class ImportOut(BaseModel):
    added: int


class AudioIn(BaseModel):
    card_id: UUID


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
