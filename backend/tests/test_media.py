from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from PIL import Image

from app.api.media import MAX_UPLOAD
from app.core.config import settings
from app.models import Media
from app.services import images, tts


def picture(format="JPEG", size=(1200, 800), **save) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "red").save(out, format, **save)
    return out.getvalue()


def opened(data: bytes) -> Image.Image:
    return Image.open(BytesIO(data))


@pytest.mark.parametrize("format", ["JPEG", "PNG", "WEBP", "HEIF"])
def test_shrink_formats(format):
    result = opened(images.shrink(picture(format)))
    assert result.format == "WEBP"
    assert result.size == (640, 427)


def test_shrink_rotates_and_drops_exif():
    exif = Image.Exif()
    exif[0x0112] = 6  # 시계 방향 90도
    exif[0x010F] = "camera"
    result = opened(images.shrink(picture(exif=exif)))
    assert result.size == (427, 640)
    assert "exif" not in result.info and not result.getexif()


def test_shrink_keeps_small_image():
    assert opened(images.shrink(picture(size=(100, 50)))).size == (100, 50)


@pytest.mark.parametrize("data", [b"not an image", picture("GIF"), picture()[:200]])
def test_shrink_rejects(data):
    with pytest.raises(ValueError):
        images.shrink(data)


def test_shrink_rejects_too_many_pixels(monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1000)
    with pytest.raises(ValueError):
        images.shrink(picture("PNG", size=(40, 40)))


def upload(client, data: bytes):
    return client.post("/api/images", files={"file": ("a.jpg", data, "image/jpeg")})


def test_upload(client, db, files):
    response = upload(client, picture())

    assert response.status_code == 201
    media = db.get(Media, response.json()["id"])
    assert media.kind == "image" and media.storage_path.endswith(".webp")
    assert opened(files[media.storage_path]).format == "WEBP"
    assert response.json()["url"] == f"https://files.test/{media.storage_path}"


def test_upload_errors(client, files):
    assert upload(client, b"text").status_code == 415
    assert upload(client, b"0" * (MAX_UPLOAD + 1)).status_code == 413
    assert not files


def test_choose_pexels(client, db):
    body = {"source_url": "https://images.pexels.com/a.jpg", "attribution": "Kim / Pexels"}

    response = client.post("/api/images/pexels", json=body)

    assert response.status_code == 201
    assert response.json()["url"] == body["source_url"]
    media = db.get(Media, response.json()["id"])
    assert (media.source_url, media.attribution) == (body["source_url"], body["attribution"])
    assert media.storage_path is None


def fake_pexels(monkeypatch, handler):
    client = httpx.Client(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(settings, "pexels_api_key", "key")
    monkeypatch.setattr(httpx, "get", client.get)


@pytest.mark.parametrize(
    "language, locale",
    [("es-ES", "es-ES"), ("cmn-CN", "zh-CN"), ("en-GB", None)],
)
def test_search(client, db, course, monkeypatch, language, locale):
    course.language_code = language
    db.commit()
    seen = []

    def handler(request):
        seen.append(request)
        photo = {"src": {"medium": "https://images.pexels.com/a.jpg"}, "photographer": "Kim"}
        return httpx.Response(200, json={"photos": [photo]})

    fake_pexels(monkeypatch, handler)

    response = client.get("/api/images/search", params={"q": "perro"})

    assert response.json() == [
        {"source_url": "https://images.pexels.com/a.jpg", "attribution": "Kim / Pexels"}
    ]
    assert seen[0].url.params.get("locale") == locale
    assert seen[0].url.params["per_page"] == "12"
    assert seen[0].headers["Authorization"] == "key"


def test_search_errors(client, course, monkeypatch):
    assert client.get("/api/images/search", params={"q": "a"}).status_code == 503
    fake_pexels(monkeypatch, lambda request: httpx.Response(429))
    assert client.get("/api/images/search", params={"q": "a"}).status_code == 502
    assert client.get("/api/images/search", params={"q": ""}).status_code == 422
    assert client.get("/api/images/search", params={"q": "a" * 101}).status_code == 422


def test_audio(client, make_card, monkeypatch):
    card = make_card()
    body = {"card_id": str(card.id)}
    assert client.post("/api/audio", json={"card_id": str(uuid4())}).status_code == 404
    assert client.post("/api/audio", json=body).status_code == 503

    monkeypatch.setattr(settings, "tts_enabled", True)
    monkeypatch.setattr(tts, "_synthesize", lambda *args: 1 / 0)
    assert client.post("/api/audio", json=body).status_code == 502

    monkeypatch.setattr(tts, "_synthesize", lambda *args: b"mp3")
    response = client.post("/api/audio", json=body)
    assert response.status_code == 200
    assert response.json()["word_audio_url"].endswith(".mp3")


def test_voice_sample(client, monkeypatch, files):
    assert client.get("/api/voices/Puck").status_code == 503

    monkeypatch.setattr(settings, "tts_enabled", True)
    assert client.get("/api/voices/Nobody").status_code == 422

    monkeypatch.setattr(tts, "_synthesize", lambda *args: 1 / 0)
    assert client.get("/api/voices/Puck").status_code == 502

    calls = []
    monkeypatch.setattr(tts, "_synthesize", lambda *args: calls.append(args) or b"mp3")
    first = client.get("/api/voices/Puck")
    second = client.get("/api/voices/Puck")

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert first.json()["url"].endswith(".mp3")
    assert calls == [(tts.SAMPLE_TEXT, "en-US", "en-US-Chirp3-HD-Puck")]
