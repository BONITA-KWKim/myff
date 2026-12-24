from fastapi import APIRouter, HTTPException

from app.core.db import Db
from app.core.profile import CurrentCourse, CurrentProfile
from app.schemas import TodayOut

router = APIRouter()


@router.get("/today")
def get_today(db: Db, profile: CurrentProfile, course: CurrentCourse) -> TodayOut:
    raise HTTPException(501)
