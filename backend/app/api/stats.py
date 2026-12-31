from datetime import timedelta

from fastapi import APIRouter
from sqlalchemy import Date, cast, func, select

from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile, today_for
from app.models import Card, ReviewLog, Sense, Word
from app.schemas import LevelAccuracy, StatsOut
from app.services import srs

router = APIRouter()

UPCOMING_DAYS = 13
HISTORY_DAYS = 84
ACCURACY_DAYS = 30


@router.get("/stats")
def get_stats(db: Db, profile: CurrentProfile, course: CurrentCourse) -> StatsOut:
    today = today_for(profile)
    mine = (Card.user_id == profile.user_id, Word.course_id == course.id)

    def count_cards(column, *where) -> dict:
        query = (
            select(column, func.count())
            .select_from(Card)
            .join(Card.sense)
            .join(Sense.word)
            .where(*mine, *where)
            .group_by(column)
        )
        return dict(db.execute(query).all())

    levels = count_cards(Card.level, Card.status.in_(("new", "active")))
    ahead = [today + timedelta(days=i) for i in range(1, UPCOMING_DAYS + 1)]
    upcoming = count_cards(Card.due_on, Card.status == "active", Card.due_on.in_(ahead))

    past = [today - timedelta(days=i) for i in reversed(range(HISTORY_DAYS))]
    # srs.study_date와 같은 계산: 사용자 시간대의 시각에서 하루 시작 시를 뺀 날짜.
    local = func.timezone(profile.timezone, ReviewLog.answered_at)
    day = cast(local - timedelta(hours=profile.day_start_hour), Date).label("day")
    history = dict(
        db.execute(
            select(day, func.count())
            .where(
                ReviewLog.user_id == profile.user_id,
                ~ReviewLog.undone,
                ReviewLog.answered_at
                >= srs.day_start(past[0], profile.timezone, profile.day_start_hour),
            )
            .group_by("day")
        ).all()
    )

    since = today - timedelta(days=ACCURACY_DAYS - 1)
    correct, korean = ReviewLog.correct, ReviewLog.used_korean
    rows = db.execute(
        select(
            ReviewLog.level_before,
            func.count().filter(correct, ~korean),
            func.count().filter(correct, korean),
            func.count().filter(~correct),
        )
        .join(Card, Card.id == ReviewLog.card_id)
        .join(Card.sense)
        .join(Sense.word)
        .where(
            *mine,
            ReviewLog.user_id == profile.user_id,
            ~ReviewLog.undone,
            ReviewLog.answered_at >= srs.day_start(since, profile.timezone, profile.day_start_hour),
        )
        .group_by(ReviewLog.level_before)
    )
    counts = {level: numbers for level, *numbers in rows}
    accuracy = [
        LevelAccuracy(level=level, correct=right, korean=helped, wrong=wrong)
        for level in range(2, srs.LAST_LEVEL + 1)
        for right, helped, wrong in [counts.get(level, (0, 0, 0))]
    ]

    graduated = db.scalar(
        select(func.count())
        .select_from(Word)
        .where(
            Word.user_id == profile.user_id,
            Word.course_id == course.id,
            Word.status == "graduated",
        )
    )

    return StatsOut(
        levels=[levels.get(level, 0) for level in range(1, srs.LAST_LEVEL + 1)],
        upcoming=[upcoming.get(d, 0) for d in ahead],
        history=[history.get(d, 0) for d in past],
        graduated_words=graduated,
        accuracy=accuracy,
    )
