"""Playwright용 서버. 로컬 Supabase에 전용 DB와 테스트 계정을 새로 만들고 실행한다."""

import os

import psycopg

PG = "postgresql://postgres:postgres@127.0.0.1:54322"
USER_ID = "00000000-0000-4000-8000-0000000000e2"
EMAIL, PASSWORD = "e2e@example.com", "e2e-local-only"  # frontend/e2e에서 같은 값을 쓴다

os.environ |= {
    "DATABASE_URL": f"{PG}/myff_e2e",
    "ALLOWED_USER_ID": USER_ID,
    "GEMINI_API_KEY": "",
    "PEXELS_API_KEY": "",
    "TTS_ENABLED": "false",
}

import uvicorn  # noqa: E402
from alembic.config import Config  # noqa: E402
from supabase import create_client  # noqa: E402

from alembic import command  # noqa: E402
from app.core.config import ROOT, settings  # noqa: E402

assert settings.supabase_url.startswith("http://127.0.0.1:"), "로컬 Supabase에서만 실행한다"

with psycopg.connect(f"{PG}/postgres", autocommit=True) as conn:
    conn.execute("DROP DATABASE IF EXISTS myff_e2e WITH (FORCE)")
    conn.execute("CREATE DATABASE myff_e2e")
    conn.execute("DELETE FROM auth.users WHERE id = %s", [USER_ID])
command.upgrade(Config(ROOT / "backend" / "alembic.ini"), "head")
create_client(settings.supabase_url, settings.supabase_secret_key).auth.admin.create_user(
    {"id": USER_ID, "email": EMAIL, "password": PASSWORD, "email_confirm": True}
)
uvicorn.run("app.main:app", port=8001)
