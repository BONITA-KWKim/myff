from fastapi import APIRouter, HTTPException

from app.core.db import Db
from app.core.profile import CurrentProfile
from app.schemas import ReviewIn, ReviewOut

router = APIRouter()


@router.post("/reviews")
def create_review(body: ReviewIn, db: Db, profile: CurrentProfile) -> ReviewOut:
    raise HTTPException(501)
