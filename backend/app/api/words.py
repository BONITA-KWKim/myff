from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.core.db import Db
from app.core.profile import CurrentCourse
from app.schemas import ImportIn, ImportOut, WordIn, WordOut, WordStatus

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
    raise HTTPException(501)


@router.post("/words", status_code=201)
def add_word(body: WordIn, db: Db, course: CurrentCourse) -> WordOut:
    raise HTTPException(501)


@router.post("/words/import")
def import_words(body: ImportIn, db: Db, course: CurrentCourse) -> ImportOut:
    raise HTTPException(501)
