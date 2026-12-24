from fastapi import APIRouter, HTTPException

from app.core.auth import UserId
from app.core.db import Db
from app.core.profile import CurrentProfile
from app.schemas import SettingsOut, SettingsUpdate

router = APIRouter()


@router.get("/settings")
def get_settings(profile: CurrentProfile) -> SettingsOut:
    raise HTTPException(501)


@router.patch("/settings")
def update_settings(body: SettingsUpdate, db: Db, profile: CurrentProfile) -> SettingsOut:
    raise HTTPException(501)


@router.get("/export")
def export_all(db: Db, user_id: UserId) -> dict[str, list[dict]]:
    raise HTTPException(501)
