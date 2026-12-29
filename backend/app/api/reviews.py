from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.core.db import Db
from app.core.profile import CurrentProfile, today_for
from app.models import Card, ReviewLog, Sense
from app.schemas import ReviewIn, ReviewOut
from app.services import srs

router = APIRouter()


@router.post("/reviews")
def create_review(body: ReviewIn, db: Db, profile: CurrentProfile) -> ReviewOut:
    # 잠근 뒤에 기록을 확인해야 동시에 온 같은 답이 두 번 반영되지 않는다.
    card = db.scalar(
        select(Card)
        .where(Card.id == body.card_id, Card.user_id == profile.user_id)
        .with_for_update(of=Card)
    )
    if card is None:
        raise HTTPException(404, "카드를 찾을 수 없습니다.")

    today = today_for(profile)
    # 끝난 카드에 온 답은 다른 기기에 남아 있던 옛 화면에서 온 것이다.
    finished = card.status in ("graduated", "rework") or (
        card.status == "active" and card.due_on > today
    )
    if not finished and db.get(ReviewLog, body.id) is None:
        result = srs.answer(card.level, card.lapses, body.correct, body.used_korean, today)
        db.add(
            ReviewLog(
                id=body.id,
                user_id=profile.user_id,
                card_id=card.id,
                answered_at=datetime.now(UTC),
                correct=body.correct,
                used_korean=body.used_korean,
                level_before=card.level,
                level_after=result.level,
            )
        )
        card.status, card.level = result.status, result.level
        card.due_on, card.lapses = result.due_on, result.lapses
        if result.status == "graduated":
            word = card.sense.word
            # 같은 단어의 두 카드가 동시에 졸업해도 마지막 쪽이 알아채도록 잠근다.
            db.refresh(word, with_for_update=True)
            left = select(Card.id).join(Card.sense).where(Sense.word_id == word.id)
            if db.scalar(left.where(Card.status != "graduated").limit(1)) is None:
                word.status = "graduated"
        db.commit()
    return ReviewOut(card_id=card.id, status=card.status, level=card.level, due_on=card.due_on)
