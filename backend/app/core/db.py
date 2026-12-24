from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# Supabase 연결 풀러(트랜잭션 모드)는 prepared statement를 지원하지 않는다.
engine = create_engine(
    settings.database_url, connect_args={"prepare_threshold": None}, pool_pre_ping=True
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db


Db = Annotated[Session, Depends(get_db)]
