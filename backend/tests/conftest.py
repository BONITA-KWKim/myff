"""로컬 Postgres의 별도 DB에서 테스트한다. 개발용 DB와 외부 서비스는 건드리지 않는다."""

import os
from uuid import UUID

import psycopg
import pytest

SERVER = os.environ.get("TEST_PG", "postgresql://postgres:postgres@127.0.0.1:54322")
DB_NAME = os.environ.get("TEST_DB", "myff_test")
USER = UUID("00000000-0000-4000-8000-000000000001")

os.environ |= {
    "DATABASE_URL": f"{SERVER}/{DB_NAME}",
    "SUPABASE_URL": "http://supabase.test",
    "SUPABASE_SECRET_KEY": "test",
    "VITE_SUPABASE_PUBLISHABLE_KEY": "public-key",
    "ALLOWED_USER_ID": str(USER),
    "GEMINI_API_KEY": "",
    "PEXELS_API_KEY": "",
    "TTS_ENABLED": "false",
}

from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from alembic import command  # noqa: E402
from app.core.auth import current_user  # noqa: E402
from app.core.config import ROOT  # noqa: E402
from app.core.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base, Card, Course, Profile, Sense, Word  # noqa: E402
from app.services import storage  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def database():
    with psycopg.connect(f"{SERVER}/postgres", autocommit=True) as conn:
        conn.execute(f'DROP DATABASE IF EXISTS "{DB_NAME}" WITH (FORCE)')
        conn.execute(f'CREATE DATABASE "{DB_NAME}"')
    command.upgrade(Config(ROOT / "backend" / "alembic.ini"), "head")
    yield
    engine.dispose()


@pytest.fixture
def db(database):
    with SessionLocal() as session:
        yield session
        session.rollback()
        for table in reversed(Base.metadata.sorted_tables):
            session.execute(table.delete())
        session.commit()


@pytest.fixture(autouse=True)
def files(monkeypatch) -> dict[str, bytes]:
    """Supabase Storage 대신 쓰는 메모리 저장소."""
    saved: dict[str, bytes] = {}
    monkeypatch.setattr(
        storage, "save", lambda path, data, content_type: saved.update({path: data})
    )
    monkeypatch.setattr(storage, "remove", lambda path: saved.pop(path, None))
    monkeypatch.setattr(
        storage, "signed_urls", lambda paths: {p: f"https://files.test/{p}" for p in paths}
    )
    return saved


@pytest.fixture
def client(db):
    """로그인한 상태의 클라이언트."""
    app.dependency_overrides[current_user] = lambda: USER
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def course(db) -> Course:
    """학습 언어(스페인어)를 고른 사용자."""
    course = Course(user_id=USER, language_code="es-ES")
    db.add(Profile(user_id=USER, course=course))
    db.commit()
    return course


@pytest.fixture
def make_card(db, course):
    """단어·뜻·카드를 한 번에 만든다. 예: make_card("perro", status="active", level=3)"""

    def make(lemma: str = "perro", **card) -> Card:
        word = Word(user_id=USER, course=course, lemma=lemma, status="learning", source="manual")
        sense = Sense(user_id=USER, word=word, definition_target="animal", meaning_ko="뜻")
        defaults = {"front_parts": ["audio"], "back_parts": ["word"], "shown_word": lemma}
        row = Card(**{"user_id": USER, "sense": sense, **defaults, **card})
        db.add(row)
        db.commit()
        return row

    return make
