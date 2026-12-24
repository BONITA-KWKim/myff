from io import BytesIO

import httpx
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

from app.core.config import settings
from app.schemas import ImageCandidate

register_heif_opener()

MAX_SIDE = 640
PEXELS_LOCALES = {
    "en-US", "pt-BR", "es-ES", "ca-ES", "de-DE", "it-IT", "fr-FR", "sv-SE", "id-ID", "pl-PL",
    "ja-JP", "zh-TW", "zh-CN", "ko-KR", "th-TH", "nl-NL", "hu-HU", "vi-VN", "cs-CZ", "da-DK",
    "fi-FI", "uk-UA", "el-GR", "ro-RO", "nb-NO", "sk-SK", "tr-TR", "ru-RU",
}  # fmt: skip


def shrink(data: bytes) -> bytes:
    """긴 변 640px의 WebP로 줄인다. 촬영 위치 같은 부가 정보는 남기지 않는다."""
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP", "HEIF"]) as image:
            image.draft("RGB", (MAX_SIDE, MAX_SIDE))
            # 작은 파일이 큰 픽셀 수를 담아 메모리를 다 쓰는 것을 막는다.
            if image.width * image.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("이미지의 픽셀 수가 너무 많습니다.")
            image.thumbnail((MAX_SIDE, MAX_SIDE))
            out = BytesIO()
            # shortcut: 색 프로파일도 버려 P3 사진은 색이 조금 옅다, 눈에 띄면 sRGB로 변환한다.
            ImageOps.exif_transpose(image).save(out, "WEBP", quality=70)
    except (OSError, SyntaxError, Image.DecompressionBombError) as e:
        raise ValueError("이미지를 열 수 없습니다.") from e
    return out.getvalue()


def search(query: str, language_code: str) -> list[ImageCandidate]:
    params = {"query": query, "per_page": 12}
    locale = "zh-CN" if language_code == "cmn-CN" else language_code
    if locale in PEXELS_LOCALES:
        params["locale"] = locale
    response = httpx.get(
        "https://api.pexels.com/v1/search",
        params=params,
        headers={"Authorization": settings.pexels_api_key},
        timeout=10,
    )
    response.raise_for_status()
    return [
        ImageCandidate(source_url=p["src"]["medium"], attribution=f"{p['photographer']} / Pexels")
        for p in response.json()["photos"]
    ]
