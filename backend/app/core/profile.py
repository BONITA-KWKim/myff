from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.core.auth import UserId
from app.core.db import Db
from app.models import Course, Profile
from app.services import srs


def get_profile(user_id: UserId, db: Db) -> Profile:
    query = select(Profile).where(Profile.user_id == user_id)
    profile = db.scalar(query)
    if profile is None:
        db.execute(insert(Profile).values(user_id=user_id).on_conflict_do_nothing())
        db.commit()
        profile = db.scalars(query).one()
    return profile


CurrentProfile = Annotated[Profile, Depends(get_profile)]


def get_course(profile: CurrentProfile) -> Course:
    if profile.course is None:
        raise HTTPException(409, "설정에서 학습 언어를 먼저 골라 주세요.")
    return profile.course


CurrentCourse = Annotated[Course, Depends(get_course)]


def today_for(profile: Profile) -> date:
    return srs.study_date(datetime.now(UTC), profile.timezone, profile.day_start_hour)
