from collections import defaultdict
from datetime import datetime
from typing import Annotated, get_args
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, update
from sqlalchemy.dialects.postgresql import insert

from app.core.db import Db
from app.core.profile import CurrentCourse
from app.models import Word
from app.schemas import (
    ImportIn,
    ImportOut,
    KnownIn,
    WordIn,
    WordOut,
    WordSet,
    WordSource,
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
    q: str = "",
    source: WordSource | None = None,
    added_at: datetime | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[WordOut]:
    query = words.visible(course, Word)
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


@router.patch("/words")
def mark_known(body: KnownIn, db: Db, course: CurrentCourse) -> None:
    """후보와 아는 단어 사이만 오간다. 다른 상태의 단어는 그대로 둔다."""
    for ids, before, after in (
        (body.known, "candidate", "known"),
        (body.candidate, "known", "candidate"),
    ):
        where = (Word.course_id == course.id, Word.id.in_(ids), Word.status == before)
        db.execute(update(Word).where(*where).values(status=after))
    db.commit()


@router.delete("/words/{word_id}")
def remove_word(word_id: UUID, db: Db, course: CurrentCourse) -> None:
    """뺀 카드와 복습 기록이 딸려 있을 수 있어 지우지 않고 상태만 바꾼다."""
    word = db.scalar(words.visible(course, Word).where(Word.id == word_id))
    if word is None:
        raise HTTPException(404, "단어를 찾을 수 없습니다.")
    if word.status not in ("candidate", "known"):
        raise HTTPException(409, "카드가 있는 단어입니다. 카드를 먼저 빼 주세요.")
    word.status = "removed"
    db.commit()


@router.post("/words/import")
def import_words(body: ImportIn, db: Db, course: CurrentCourse) -> ImportOut:
    if body.text:
        lemmas, source = words.lemmas_from_text(body.text, course.language_code), "text"
    elif body.top_n:
        top = words.top_lemmas(body.top_n, course.language_code)
        lemmas, source = dict.fromkeys(top, ""), "frequency"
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
            "sentence": sentence,
            "freq_rank": words.freq_rank(lemma, course.language_code),
        }
        for lemma, sentence in lemmas.items()
    ]
    stmt = insert(Word)
    # 이미 있는 단어는 비어 있는 문장만 채운다.
    stmt = stmt.on_conflict_do_update(
        index_elements=[Word.course_id, Word.lemma],
        set_={"sentence": stmt.excluded.sentence},
        where=(Word.sentence == "") & (stmt.excluded.sentence != ""),
    )
    # created_at 기본값 now()는 트랜잭션 시작 시각이라, 이번에 새로 넣은 줄만 참이다.
    added = db.scalars(stmt.returning(Word.created_at == func.now()), rows).all()
    db.commit()
    return ImportOut(added=sum(added))
