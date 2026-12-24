from uuid import uuid4

import pytest

from app.core.config import settings
from app.core.profile import today_for
from app.models import Card, Course, Media, Profile, Sense, Word
from app.schemas import CardDraft
from app.services import ai, tts
from tests.conftest import USER

NEW = {
    "word": "perro",
    "definition_target": "animal que ladra",
    "meaning_ko": "개",
    "types": ["picture", "listening", "cloze", "listening"],
    "cloze_front": "El ____ ladra.",
    "cloze_back": "El perro ladra.",
}


@pytest.fixture(autouse=True)
def spoken(monkeypatch) -> list[str]:
    """TTS 대신 비어 있는 음성만 채우고, 읽은 글을 모은다."""
    texts: list[str] = []

    def attach_audio(db, card):
        targets = [("word_audio_id", card.sense.word.lemma if card.type == "cloze" else card.back)]
        if card.type == "cloze":
            targets.append(("sentence_audio_id", card.back))
        for column, text in targets:
            if getattr(card, column) is None:
                path = f"{uuid4()}.mp3"
                media = Media(user_id=USER, kind="audio", storage_path=path, char_count=len(text))
                db.add(media)
                db.flush()
                setattr(card, column, media.id)
                texts.append(text)
        db.commit()

    monkeypatch.setattr(tts, "attach_audio", attach_audio)
    return texts


def image(db, files, user_id=USER) -> Media:
    media = Media(user_id=user_id, kind="image", storage_path=f"{uuid4()}.webp")
    db.add(media)
    db.commit()
    files[media.storage_path] = b"img"
    return media


def test_draft(client, course, monkeypatch):
    body = {"word": "perro"}
    assert client.post("/api/cards/draft", json=body).status_code == 503

    monkeypatch.setattr(settings, "gemini_api_key", "test")
    draft = CardDraft(
        senses=[
            {
                "part_of_speech": "n",
                "definition_target": "animal",
                "meaning_ko": "개",
                "cloze_front": "El ____.",
                "cloze_back": "El perro.",
                "image_query": "perro",
            }
        ]
    )
    monkeypatch.setattr(ai, "draft_senses", lambda word, language: draft)
    assert client.post("/api/cards/draft", json=body).json() == draft.model_dump()

    def fail(word, language):
        raise ai.AiError("down")

    monkeypatch.setattr(ai, "draft_senses", fail)
    assert client.post("/api/cards/draft", json=body).status_code == 502


def test_create(client, db, course, files, spoken):
    picture = image(db, files)
    response = client.post("/api/cards", json=NEW | {"image_media_id": str(picture.id)})
    assert response.status_code == 201
    cards = response.json()
    assert [(c["type"], c["front"], c["back"]) for c in cards] == [
        ("picture", "", "perro"),
        ("listening", "", "perro"),
        ("cloze", "El ____ ladra.", "El perro ladra."),
    ]
    assert all(c["status"] == "new" and c["level"] == 1 and c["due_on"] is None for c in cards)
    assert all(c["word_audio_url"] and c["image_url"] for c in cards)
    assert [bool(c["sentence_audio_url"]) for c in cards] == [False, False, True]
    assert db.query(Sense).count() == 1
    assert db.query(Word).one().status == "learning"

    # 같은 단어는 다시 쓰고 뜻만 늘어난다.
    client.post("/api/cards", json=NEW | {"types": ["listening"]})
    assert db.query(Word).count() == 1
    assert db.query(Sense).count() == 2


def test_create_rejects_image_that_is_not_mine(client, db, course, files):
    other = image(db, files, user_id=uuid4())
    for media_id in (other.id, uuid4()):
        response = client.post("/api/cards", json=NEW | {"image_media_id": str(media_id)})
        assert response.status_code == 404
    assert db.query(Card).count() == 0


def test_list_and_get(client, db, course, make_card):
    perro = make_card("perro")
    gato = make_card("gato", status="active")
    french = Course(user_id=USER, language_code="fr-FR")
    word = Word(user_id=USER, course=french, lemma="chien", source="manual")
    sense = Sense(user_id=USER, word=word, definition_target="", meaning_ko="")
    other = Card(user_id=uuid4(), sense=sense, type="listening", back="chien")
    db.add(other)
    db.commit()

    def ids(**params):
        return [c["id"] for c in client.get("/api/cards", params=params).json()]

    assert ids() == [str(perro.id), str(gato.id)]
    assert ids(status="active") == [str(gato.id)]
    assert ids(word_id=str(perro.sense.word_id)) == [str(perro.id)]
    assert client.get(f"/api/cards/{perro.id}").json()["word"] == "perro"
    assert client.get(f"/api/cards/{other.id}").status_code == 404
    assert client.patch(f"/api/cards/{other.id}", json={}).status_code == 404


def test_patch_only_sent_fields(client, db, course, files, spoken):
    picture = image(db, files)
    card = client.post(
        "/api/cards",
        json=NEW | {"types": ["listening"], "image_media_id": str(picture.id)},
    ).json()[0]
    spoken.clear()

    changed = client.patch(
        f"/api/cards/{card['id']}", json={"meaning_ko": "강아지", "personal_note": "메모"}
    ).json()
    assert changed["meaning_ko"] == "강아지"
    assert changed["personal_note"] == "메모"
    assert changed["definition_target"] == NEW["definition_target"]
    assert changed["image_url"] == card["image_url"]
    assert changed["word_audio_url"] == card["word_audio_url"]
    assert spoken == []


@pytest.mark.parametrize(
    ("kind", "back", "audio"),
    [("listening", "gato", "word_audio_url"), ("cloze", "El can ladra.", "sentence_audio_url")],
)
def test_patch_back_renews_audio(client, db, course, files, spoken, kind, back, audio):
    card = client.post("/api/cards", json=NEW | {"types": [kind]}).json()[0]
    old_path = card[audio].removeprefix("https://files.test/")
    files[old_path] = b"mp3"
    spoken.clear()

    changed = client.patch(f"/api/cards/{card['id']}", json={"back": back}).json()
    assert changed[audio] and changed[audio] != card[audio]
    assert spoken == [back]
    assert old_path not in files
    if kind == "cloze":
        assert changed["word_audio_url"] == card["word_audio_url"]


def test_patch_image_removes_only_unused(client, db, course, files):
    picture = image(db, files)
    body = NEW | {"types": ["picture", "listening"], "image_media_id": str(picture.id)}
    first, second = client.post("/api/cards", json=body).json()
    path = picture.storage_path

    response = client.patch(f"/api/cards/{first['id']}", json={"image_media_id": None})
    assert response.json()["image_url"] is None
    assert path in files  # 다른 카드가 아직 쓴다.
    client.patch(f"/api/cards/{second['id']}", json={"image_media_id": None})
    assert path not in files

    other = image(db, files, user_id=uuid4())
    response = client.patch(f"/api/cards/{first['id']}", json={"image_media_id": str(other.id)})
    assert response.status_code == 404


def test_patch_cloze_front_cannot_be_empty(client, make_card):
    card = make_card(type="cloze", front="El ____.", back="El perro.")
    assert client.patch(f"/api/cards/{card.id}", json={"front": "  "}).status_code == 422
    assert client.get(f"/api/cards/{card.id}").json()["front"] == "El ____."


def test_patch_brings_back_rework_card(client, db, make_card):
    card = make_card(status="rework", level=1, lapses=4)
    changed = client.patch(f"/api/cards/{card.id}", json={"personal_note": "새 단서"}).json()
    today = today_for(db.query(Profile).one())
    assert (changed["status"], changed["level"], changed["lapses"]) == ("active", 1, 0)
    assert changed["due_on"] == today.isoformat()


def test_front_can_never_become_empty(client, make_card, db):
    cloze = make_card("ir", type="cloze", front="Yo ____ a casa.", back="Yo voy a casa.")
    assert client.patch(f"/api/cards/{cloze.id}", json={"front": "Yo voy"}).status_code == 422

    picture = make_card("gato", type="picture")
    url = f"/api/cards/{picture.id}"
    assert client.patch(url, json={"definition_target": ""}).status_code == 422
    assert client.patch(url, json={"definition_target": "felino"}).status_code == 200

    sibling = Card(user_id=picture.user_id, sense=picture.sense, type="listening", back="gato")
    db.add(sibling)
    db.commit()
    url = f"/api/cards/{sibling.id}"
    assert client.patch(url, json={"definition_target": ""}).status_code == 422


def test_cloze_needs_a_blank(client, course):
    body = {"word": "ir", "types": ["cloze"], "cloze_front": "Yo voy.", "cloze_back": "Yo voy."}
    r = client.post("/api/cards", json=body)
    assert r.status_code == 422
    assert "빈칸(____)" in r.json()["detail"][0]["msg"]
