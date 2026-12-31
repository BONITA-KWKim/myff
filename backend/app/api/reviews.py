from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.core.db import Db
from app.core.profile import CurrentProfile, today_for
from app.models import Card, ReviewLog
from app.schemas import ReviewIn, ReviewOut
from app.services import srs
from app.services.cards import settle_word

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
    finished = card.status in ("graduated", "rework", "removed") or (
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
            settle_word(db, card.sense.word)
        db.commit()
    return ReviewOut(card_id=card.id, status=card.status, level=card.level, due_on=card.due_on)


@router.delete("/reviews/{review_id}")
def undo_review(review_id: UUID, db: Db, profile: CurrentProfile) -> ReviewOut:
    """마지막 답을 되돌린다. 기록은 지우지 않고 표시만 한다."""
    log = db.scalar(
        select(ReviewLog).where(ReviewLog.id == review_id, ReviewLog.user_id == profile.user_id)
    )
    if log is None:
        raise HTTPException(404, "답한 기록을 찾을 수 없습니다.")
    # 카드를 잠근 뒤에 기록을 다시 읽어야 동시에 온 되돌리기가 두 번 반영되지 않는다.
    card = db.scalar(select(Card).where(Card.id == log.card_id).with_for_update(of=Card))
    db.refresh(log)

    # 다시 온 요청은 지금 상태만 돌려준다.
    if not log.undone:
        # 최근 둘: 이 답이 마지막인지, 앞선 답이 있는지 본다.
        latest = db.scalars(
            select(ReviewLog.id)
            .where(ReviewLog.card_id == card.id, ~ReviewLog.undone)
            .order_by(ReviewLog.answered_at.desc())
            .limit(2)
        ).all()
        if latest[0] != log.id or card.level != log.level_after or card.status == "removed":
            raise HTTPException(409, "이 답은 이제 되돌릴 수 없습니다.")

        graduated = card.status == "graduated"
        log.undone = True
        card.level = log.level_before
        if not log.correct and log.level_before >= 2:
            card.lapses = max(card.lapses - 1, 0)
        # 앞선 답이 없으면 새 카드였다. 예전 날짜는 남지 않으므로 오늘 다시 답하게 한다.
        if len(latest) == 1:
            card.status, card.due_on = "new", None
        else:
            card.status, card.due_on = "active", today_for(profile)
        if graduated:
            settle_word(db, card.sense.word)
        db.commit()
    return ReviewOut(card_id=card.id, status=card.status, level=card.level, due_on=card.due_on)
