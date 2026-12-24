"""Supabase Storage의 비공개 버킷. 화면에는 잠깐만 유효한 주소를 준다."""

from collections.abc import Collection
from functools import lru_cache

from supabase import create_client

from app.core.config import settings

URL_SECONDS = 60 * 60


@lru_cache
def _bucket():
    client = create_client(settings.supabase_url, settings.supabase_secret_key)
    return client.storage.from_("media")


def save(path: str, data: bytes, content_type: str) -> None:
    _bucket().upload(path, data, {"content-type": content_type, "upsert": "true"})


def remove(path: str) -> None:
    _bucket().remove([path])


def signed_urls(paths: Collection[str]) -> dict[str, str]:
    if not paths:
        return {}
    rows = _bucket().create_signed_urls(list(paths), URL_SECONDS)
    return {r["path"]: r["signedURL"] for r in rows if r["signedURL"]}
