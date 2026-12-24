from fastapi import APIRouter
from sqlalchemy import func, select

from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile, today_for
from app.models import Card, ReviewLog, Sense, Word
from app.schemas import TodayOut
from app.services import srs
from app.services.cards import cards_out

router = APIRouter()


@router.get("/today")
def get_today(db: Db, profile: CurrentProfile, course: CurrentCourse) -> TodayOut:
    today = today_for(profile)
    start = srs.day_start(today, profile.timezone, profile.day_start_hour)
    mine = (
        select(Card)
        .join(Card.sense)
        .join(Sense.word)
        .where(Card.user_id == profile.user_id, Word.course_id == course.id)
    )

    # 카드별 첫 기록이 오늘이면 오늘 처음 연 새 카드다.
    logs = db.execute(
        select(ReviewLog.card_id, func.min(ReviewLog.answered_at))
        .where(ReviewLog.card_id.in_(mine.with_only_columns(Card.id)))
        .group_by(ReviewLog.card_id)
        .having(func.max(ReviewLog.answered_at) >= start)
    ).all()
    answered = {card_id for card_id, _ in logs}
    started = {card_id for card_id, first in logs if first >= start}

    due = db.scalars(mine.where(Card.status == "active", Card.due_on <= today)).all()
    # 오늘 틀려서 다시 나온 카드는 상한과 상관없이 넣는다.
    again = [c for c in due if c.id in answered]
    rest = [c for c in due if c.id not in answered]
    limit = profile.daily_review_limit - len(answered - started)
    reviews = sorted(
        again + srs.pick_reviews(rest, today, limit), key=lambda c: c.level, reverse=True
    )

    overdue = sum(c.due_on < today for c in due)
    new = []
    if not overdue:
        new = db.scalars(
            mine.where(Card.status == "new")
            .order_by(Card.created_at, Card.id)
            .limit(max(profile.daily_new_limit - len(started), 0))
        ).all()
    rework = db.scalar(
        mine.where(Card.status == "rework").with_only_columns(
            func.count(), maintain_column_froms=True
        )
    )

    out = cards_out([*reviews, *new])
    return TodayOut(
        date=today,
        reviews=out[: len(reviews)],
        new_cards=out[len(reviews) :],
        overdue_count=overdue,
        rework_count=rework,
    )
