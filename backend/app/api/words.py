from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.core.db import Db
from app.core.profile import CurrentCourse
from app.models import Word
from app.schemas import ImportIn, ImportOut, WordIn, WordOut, WordStatus
from app.services import words

router = APIRouter()


@router.get("/words")
def list_words(
    db: Db,
    course: CurrentCourse,
    status: WordStatus | None = None,
    q: str = "",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[WordOut]:
    query = select(Word).where(Word.course_id == course.id)
    if status:
        query = query.where(Word.status == status)
    if q:
        query = query.where(Word.lemma.icontains(q, autoescape=True))
    query = query.order_by(Word.freq_rank.asc().nulls_last(), Word.lemma)
    return db.scalars(query.offset(offset).limit(limit)).all()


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
