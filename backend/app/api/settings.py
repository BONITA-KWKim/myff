from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.core.auth import UserId
from app.core.db import Db
from app.core.profile import CurrentProfile
from app.models import Base, Course, Profile
from app.schemas import SettingsOut, SettingsUpdate

router = APIRouter()


def _out(profile: Profile) -> SettingsOut:
    course = profile.course
    return SettingsOut(
        language_code=course.language_code if course else None,
        tts_voice=course.tts_voice if course else "Kore",
        daily_new_limit=profile.daily_new_limit,
        daily_review_limit=profile.daily_review_limit,
    )


@router.get("/settings")
def get_settings(profile: CurrentProfile) -> SettingsOut:
    return _out(profile)


@router.patch("/settings")
def update_settings(body: SettingsUpdate, db: Db, profile: CurrentProfile) -> SettingsOut:
    if body.language_code:
        course = db.scalar(
            select(Course).where(
                Course.user_id == profile.user_id, Course.language_code == body.language_code
            )
        )
        profile.course = course or Course(user_id=profile.user_id, language_code=body.language_code)
        # 지금 쓰는 단어장은 늘 보여야 하므로, 숨긴 언어를 다시 고르면 숨김을 푼다.
        profile.course.hidden = False
    if body.tts_voice:
        if profile.course is None:
            raise HTTPException(409, "설정에서 학습 언어를 먼저 골라 주세요.")
        profile.course.tts_voice = body.tts_voice
    if body.daily_new_limit is not None:
        profile.daily_new_limit = body.daily_new_limit
    if body.daily_review_limit is not None:
        profile.daily_review_limit = body.daily_review_limit
    db.commit()
    return _out(profile)


@router.get("/export")
def export_all(db: Db, user_id: UserId) -> dict[str, list[dict]]:
    return {
        table.name: [
            dict(row)
            for row in db.execute(select(table).where(table.c.user_id == user_id)).mappings()
        ]
        for table in Base.metadata.sorted_tables
    }
