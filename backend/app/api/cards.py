from uuid import UUID

from fastapi import APIRouter, HTTPException

from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile
from app.schemas import CardCreate, CardDraft, CardOut, CardStatus, CardUpdate, DraftIn

router = APIRouter()


@router.post("/cards/draft")
def draft_card(body: DraftIn, course: CurrentCourse) -> CardDraft:
    raise HTTPException(501)


@router.post("/cards", status_code=201)
def create_cards(body: CardCreate, db: Db, course: CurrentCourse) -> list[CardOut]:
    raise HTTPException(501)


@router.get("/cards")
def list_cards(
    db: Db, course: CurrentCourse, word_id: UUID | None = None, status: CardStatus | None = None
) -> list[CardOut]:
    raise HTTPException(501)


@router.get("/cards/{card_id}")
def get_card(card_id: UUID, db: Db, profile: CurrentProfile) -> CardOut:
    raise HTTPException(501)


@router.patch("/cards/{card_id}")
def update_card(card_id: UUID, body: CardUpdate, db: Db, profile: CurrentProfile) -> CardOut:
    raise HTTPException(501)
