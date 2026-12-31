from datetime import date

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session, aliased

from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile, today_for
from app.models import Card, Course, Profile, ReviewLog, Sense, Word
from app.schemas import CourseOut, CourseUpdate, LanguageCode, TodayOut
from app.services import srs
from app.services.cards import cards_out

router = APIRouter()


def _mine(profile: Profile, course: Course):
    return (
        select(Card)
        .join(Card.sense)
        .join(Sense.word)
        .where(Card.user_id == profile.user_id, Word.course_id == course.id)
    )


def _pick(db: Session, profile: Profile, course: Course, today: date):
    """오늘 볼 복습 카드와 새 카드, 밀린 카드 수."""
    start = srs.day_start(today, profile.timezone, profile.day_start_hour)
    mine = _mine(profile, course)

    # 카드별 첫 기록이 오늘이면 오늘 처음 연 새 카드다.
    logs = db.execute(
        select(ReviewLog.card_id, func.min(ReviewLog.answered_at))
        .where(ReviewLog.card_id.in_(mine.with_only_columns(Card.id)), ~ReviewLog.undone)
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
    reviews = srs.spread(reviews, lambda c: c.sense.word_id)

    overdue = sum(c.due_on < today for c in due)
    new = []
    if not overdue:
        # 같은 단어의 카드가 이어지지 않게, 오늘 답했거나 복습할 단어의 새 카드는 미룬다.
        card, sense = aliased(Card), aliased(Sense)
        busy = (
            select(sense.word_id)
            .join(card, card.sense_id == sense.id)
            .where(card.id.in_(answered | {c.id for c in due}))
        )
        # 남은 단어마다 먼저 만든 카드 한 장
        firsts = (
            mine.where(Card.status == "new", Sense.word_id.not_in(busy))
            .with_only_columns(Card.id)
            .ext(distinct_on(Sense.word_id))
            .order_by(Sense.word_id, Card.created_at, Card.id)
            .correlate(None)
        )
        new = db.scalars(
            select(Card)
            .where(Card.id.in_(firsts))
            .order_by(Card.created_at, Card.id)
            .limit(max(profile.daily_new_limit - len(started), 0))
        ).all()
    return reviews, new, overdue


@router.get("/today")
def get_today(db: Db, profile: CurrentProfile, course: CurrentCourse) -> TodayOut:
    today = today_for(profile)
    reviews, new, overdue = _pick(db, profile, course, today)
    rework = db.scalar(
        _mine(profile, course)
        .where(Card.status == "rework")
        .with_only_columns(func.count(), maintain_column_froms=True)
    )

    out = cards_out([*reviews, *new])
    return TodayOut(
        date=today,
        reviews=out[: len(reviews)],
        new_cards=out[len(reviews) :],
        overdue_count=overdue,
        rework_count=rework,
    )


@router.get("/courses")
def get_courses(db: Db, profile: CurrentProfile) -> list[CourseOut]:
    return db.scalars(
        select(Course)
        .where(Course.user_id == profile.user_id)
        .order_by(Course.created_at, Course.id)
    ).all()


@router.patch("/courses/{language_code}")
def update_course(
    language_code: LanguageCode, body: CourseUpdate, db: Db, profile: CurrentProfile
) -> list[CourseOut]:
    course = db.scalar(
        select(Course).where(
            Course.user_id == profile.user_id, Course.language_code == language_code
        )
    )
    if course is None:
        raise HTTPException(404, "단어장을 찾을 수 없습니다.")
    if body.hidden and course.id == profile.course_id:
        raise HTTPException(
            409, "지금 쓰는 단어장은 숨길 수 없습니다. 다른 단어장으로 바꾼 뒤 숨겨 주세요."
        )
    course.hidden = body.hidden
    db.commit()
    return get_courses(db, profile)
