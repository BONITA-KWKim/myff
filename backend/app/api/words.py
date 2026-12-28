from collections import defaultdict
from datetime import datetime
from typing import Annotated, get_args

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy.dialects.postgresql import insert

from app.core.db import Db
from app.core.profile import CurrentCourse
from app.models import Word
from app.schemas import (
    ImportIn,
    ImportOut,
    WordIn,
    WordOut,
    WordSet,
    WordSource,
    WordStatus,
)
from app.services import words

router = APIRouter()

SET_SIZE = 60


@router.get("/words/sets")
def list_word_sets(db: Db, course: CurrentCourse) -> list[WordSet]:
    query = words.visible(course, Word.source, Word.created_at, Word.status)
    groups = defaultdict(list)
    for source, created_at, status in db.execute(query.order_by(*words.ORDER)):
        # 글 하나에서 뽑은 단어는 한 트랜잭션에 저장돼 created_at이 같다.
        groups[source, created_at if source == "text" else None].append(status)
    keys = sorted(groups, key=lambda k: k[1].timestamp() if k[1] else 0, reverse=True)
    keys.sort(key=lambda k: get_args(WordSource).index(k[0]))
    return [
        WordSet(
            source=source,
            added_at=added_at,
            offset=offset,
            statuses=groups[source, added_at][offset : offset + SET_SIZE],
        )
        for source, added_at in keys
        for offset in range(0, len(groups[source, added_at]), SET_SIZE)
    ]


@router.get("/words")
def list_words(
    db: Db,
    course: CurrentCourse,
    status: WordStatus | None = None,
    q: str = "",
    source: WordSource | None = None,
    added_at: datetime | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[WordOut]:
    query = words.visible(course, Word)
    if status:
        query = query.where(Word.status == status)
    if q:
        query = query.where(Word.lemma.icontains(q, autoescape=True))
    if source:
        query = query.where(Word.source == source)
    if added_at:
        query = query.where(Word.created_at == added_at)
    found = db.scalars(query.order_by(*words.ORDER).offset(offset).limit(limit)).all()
    info = words.card_info(db, [w.id for w in found])
    return [WordOut.model_validate(w).model_copy(update=info.get(w.id)) for w in found]


@router.post("/words", status_code=201)
def add_word(body: WordIn, db: Db, course: CurrentCourse) -> WordOut:
    word = words.get_or_create(db, course, body.lemma)
    db.commit()
    return word


@router.post("/words/import")
def import_words(body: ImportIn, db: Db, course: CurrentCourse) -> ImportOut:
    if body.text:
        lemmas, source = words.lemmas_from_text(body.text, course.language_code), "text"
    elif body.top_n:
        lemmas, source = words.top_lemmas(body.top_n, course.language_code), "frequency"
    else:
        raise HTTPException(422, "글이나 가져올 단어 수를 입력해 주세요.")
    if not lemmas:
        return ImportOut(added=0)
    rows = [
        {
            "user_id": course.user_id,
            "course_id": course.id,
            "lemma": lemma,
            "source": source,
            "freq_rank": words.freq_rank(lemma, course.language_code),
        }
        for lemma in lemmas
    ]
    added = db.scalars(insert(Word).on_conflict_do_nothing().returning(Word.id), rows).all()
    db.commit()
    return ImportOut(added=len(added))
