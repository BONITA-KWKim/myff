"""단어 뽑기, 기본형, 빈도. 단어 자르기가 필요한 언어는 줄이나 띄어쓰기로만 나눈다."""

from functools import lru_cache

import simplemma
import wordfreq
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Course, Word

UNSEGMENTED = {"ja", "zh"}


def _lang(language_code: str) -> str:
    lang = language_code.split("-")[0]
    return "zh" if lang == "cmn" else lang


@lru_cache(maxsize=2)
def _ranks(lang: str) -> dict[str, int]:
    return {w: i for i, w in enumerate(wordfreq.top_n_list(lang, 50_000), start=1)}


def freq_rank(lemma: str, language_code: str) -> int | None:
    return _ranks(_lang(language_code)).get(lemma.lower())


def _lemmas(tokens: list[str], lang: str) -> list[str]:
    """기본형으로 합치고, 글자가 없는 것(숫자·기호)과 중복을 뺀다. 나온 순서는 지킨다."""
    found = (t if lang in UNSEGMENTED else simplemma.lemmatize(t, lang) for t in tokens)
    return list(dict.fromkeys(w for w in found if any(c.isalpha() for c in w) and len(w) <= 100))


def lemmas_from_text(text: str, language_code: str) -> list[str]:
    lang = _lang(language_code)
    return _lemmas(text.split() if lang in UNSEGMENTED else wordfreq.tokenize(text, lang), lang)


def top_lemmas(n: int, language_code: str) -> list[str]:
    lang = _lang(language_code)
    return _lemmas(wordfreq.top_n_list(lang, n), lang)


def get_or_create(db: Session, course: Course, lemma: str, source: str = "manual") -> Word:
    word = db.scalar(select(Word).where(Word.course_id == course.id, Word.lemma == lemma))
    if word is None:
        word = Word(
            user_id=course.user_id,
            course=course,
            lemma=lemma,
            source=source,
            status="candidate",
            freq_rank=freq_rank(lemma, course.language_code),
        )
        db.add(word)
    return word
