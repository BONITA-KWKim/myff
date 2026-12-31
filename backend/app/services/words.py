"""단어 뽑기, 기본형, 빈도. 단어 자르기가 필요한 언어는 줄이나 띄어쓰기로만 나눈다."""

import re
from collections.abc import Collection
from functools import lru_cache
from uuid import UUID

import simplemma
import wordfreq
from sqlalchemy import Select, and_, func, select
from sqlalchemy.orm import Session

from app.models import Card, Course, Media, Sense, Word
from app.services import storage

UNSEGMENTED = {"ja", "zh"}
# 단어 목록과 세트가 함께 쓰는 순서
ORDER = (Word.freq_rank.asc().nulls_last(), Word.lemma)
# 줄바꿈, 문장 부호 뒤의 띄어쓰기, 전각 부호 바로 뒤에서 자른다. 닫는 따옴표·괄호는 앞 문장에 둔다.
# 간단히 자르기 때문에 "Sr." 같은 줄임말에서도 잘린다.
SENTENCE_END = re.compile(
    r"""\n+
    |(?<=[.!?…])\s+(?!»(?:\s|$))     # 프랑스어는 » 앞을 띄운다
    |(?<=[.!?…]["'”’“»«)\]])\s+
    |(?<=[.!?…]\s»)\s+
    |(?<=[。！？])(?![。！？」』”’）"'])
    |(?<=[。！？][」』”’）"'])""",
    re.VERBOSE,
)
# 마침표 없는 글은 통째로 한 문장이 되므로 이보다 길면 저장하지 않는다.
MAX_SENTENCE = 500


def _lang(language_code: str) -> str:
    lang = language_code.split("-")[0]
    return "zh" if lang == "cmn" else lang


def fragments(language_code: str) -> set[str]:
    """글을 자를 때 생기는 조각(l', qu', j' 따위)."""
    found = {*"bcdfghjklmnpqrstvwxz", "qu"}
    # 폴란드어의 w, z는 진짜 단어다.
    return found - {"w", "z"} if _lang(language_code) == "pl" else found


@lru_cache(maxsize=2)
def _ranks(lang: str) -> dict[str, int]:
    return {w: i for i, w in enumerate(wordfreq.top_n_list(lang, 50_000), start=1)}


def freq_rank(lemma: str, language_code: str) -> int | None:
    return _ranks(_lang(language_code)).get(lemma.lower())


def _lemmas(tokens: list[str], lang: str) -> list[str]:
    """기본형으로 합치고, 글자가 없는 것(숫자·기호)과 조각, 중복을 뺀다. 나온 순서는 지킨다."""
    found = (t if lang in UNSEGMENTED else simplemma.lemmatize(t, lang) for t in tokens)
    skip = fragments(lang)
    return list(
        dict.fromkeys(
            w for w in found if any(c.isalpha() for c in w) and len(w) <= 100 and w not in skip
        )
    )


def _tokens(text: str, lang: str) -> list[str]:
    return text.split() if lang in UNSEGMENTED else wordfreq.tokenize(text, lang)


def lemmas_from_text(text: str, language_code: str) -> dict[str, str]:
    """기본형 → 처음 나온 문장. 순서는 글에 나온 순서다."""
    lang = _lang(language_code)
    first: dict[str, str] = {}
    for sentence in SENTENCE_END.split(text):
        sentence = sentence.strip()
        tokens = _tokens(sentence, lang)
        # 한 단어뿐인 줄(단어 목록)은 단어를 설명해 주지 않는다.
        kept = sentence if len(tokens) > 1 and len(sentence) <= MAX_SENTENCE else ""
        for lemma in _lemmas(tokens, lang):
            first[lemma] = first.get(lemma) or kept
    # 일본어·중국어는 띄어쓰기 없이 붙은 덩어리가 문장에서 잘리므로, 단어는 글 전체에서 뽑는다.
    return {w: first.get(w, "") for w in _lemmas(_tokens(text, lang), lang)}


def top_lemmas(n: int, language_code: str) -> list[str]:
    lang = _lang(language_code)
    return _lemmas(wordfreq.top_n_list(lang, n), lang)


def visible(course: Course, *columns) -> Select:
    """지금 언어의 단어. 예전에 저장된 조각은 배우는 중이거나 직접 넣은 것만 보여 준다."""
    hidden = and_(
        Word.lemma.in_(fragments(course.language_code)),
        Word.status == "candidate",
        Word.source != "manual",
    )
    return select(*columns).where(Word.course_id == course.id, Word.status != "removed", ~hidden)


def card_info(db: Session, word_ids: Collection[UUID]) -> dict[UUID, dict]:
    """카드가 있는 단어의 level·meaning_ko·image_url. 이미지 주소는 한 번에 만든다."""
    rows = db.execute(
        select(Sense.word_id, Card.level, Sense.meaning_ko, Media.source_url, Media.storage_path)
        .select_from(Card)
        .join(Card.sense)
        .outerjoin(Card.image)
        .where(Sense.word_id.in_(word_ids), Card.status != "removed")
        .order_by(Card.created_at, Card.id)
    )
    info, images = {}, {}
    for word_id, level, meaning_ko, source_url, path in rows:
        item = info.setdefault(word_id, {"level": level, "meaning_ko": ""})
        item["level"] = min(item["level"], level)
        item["meaning_ko"] = item["meaning_ko"] or meaning_ko
        if source_url or path:
            images.setdefault(word_id, (source_url, path))
    urls = storage.signed_urls({path for source_url, path in images.values() if not source_url})
    for word_id, (source_url, path) in images.items():
        info[word_id]["image_url"] = source_url or urls.get(path)
    return info


def get_or_create(db: Session, course: Course, lemma: str) -> Word:
    """똑같은 단어, 대소문자만 다른 단어 순서로 찾는다. 뺐거나 아는 단어는 후보로 돌린다."""
    same = found = Word.lemma == lemma
    # 독일어는 대문자로 뜻이 갈린다(essen 먹다, Essen 음식).
    if _lang(course.language_code) != "de":
        found = func.lower(Word.lemma) == func.lower(lemma)
    query = select(Word).where(Word.course_id == course.id, found).order_by(same.desc()).limit(1)
    word = db.scalar(query)
    if word is None:
        word = Word(
            user_id=course.user_id,
            course=course,
            lemma=lemma,
            source="manual",
            status="candidate",
            freq_rank=freq_rank(lemma, course.language_code),
        )
        db.add(word)
    elif word.status in ("removed", "known"):
        word.status = "candidate"
    return word
