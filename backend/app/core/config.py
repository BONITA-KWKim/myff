from pathlib import Path
from uuid import UUID

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str
    supabase_url: str
    supabase_secret_key: str
    vite_supabase_publishable_key: str  # 화면에 공개되는 키
    allowed_user_id: UUID

    # 아래 값이 비어 있으면 그 기능만 꺼지고, 나머지는 그대로 동작한다.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    pexels_api_key: str = ""
    tts_enabled: bool = False
    tts_api_key: str = ""


settings = Settings()
