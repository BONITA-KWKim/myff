from datetime import UTC, datetime
from uuid import uuid4

import pytest

from app.core.config import settings
from app.core.profile import today_for
from app.models import Card, Course, Media, Profile, ReviewLog, Sense, Word
from app.schemas import CardDraft
from app.services import ai, storage, tts
from tests.conftest import USER

# conftest가 테스트마다 바꿔 넣기 전의 진짜 함수
REAL_SIGNED_URLS = storage.signed_urls


def sides_of(*front, back=("word",)) -> dict:
    return {"front": list(front), "back": list(back)}


PICTURE = sides_of("image")
LISTENING = sides_of("audio")
CLOZE = sides_of("cloze", back=("sentence",))

NEW = {
    "word": "perro",
    "definition_target": "animal que ladra",
    "meaning_ko": "개",
    "sentence": "El perro ladra.",
    "cloze_front": "El ____ ladra.",
    "cloze_other": "El perro ____.",
    "cards": [LISTENING],
}


@pytest.fixture(autouse=True)
def spoken(monkeypatch) -> list[str]:
    """TTS 대신 비어 있는 음성만 채우고, 읽은 글을 모은다."""
    texts: list[str] = []

    def attach_audio(db, card):
        for name, text in tts.texts(card).items():
            if getattr(card, f"{name}_id") is None:
                path = f"{uuid4()}.mp3"
                media = Media(user_id=USER, kind="audio", storage_path=path, char_count=len(text))
                db.add(media)
                db.flush()
                setattr(card, f"{name}_id", media.id)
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
    body = {"word": "perro", "sentence": "El perro ladra."}
    assert client.post("/api/cards/draft", json=body).status_code == 503

    monkeypatch.setattr(settings, "gemini_api_key", "test")
    draft = CardDraft(
        senses=[
            {
                "part_of_speech": "n",
                "definition_target": "animal",
                "meaning_ko": "개",
                "sentence": "El perro.",
                "cloze_front": "El ____.",
                "cloze_other": "____ perro.",
                "image_query": "perro",
            }
        ]
    )
    asked = []
    monkeypatch.setattr(ai, "draft_senses", lambda *args: asked.append(args) or draft)
    assert client.post("/api/cards/draft", json=body).json() == draft.model_dump()
    assert asked == [("perro", "es-ES", "El perro ladra.")]

    def fail(*args):
        raise ai.AiError("down")

    monkeypatch.setattr(ai, "draft_senses", fail)
    assert client.post("/api/cards/draft", json=body).status_code == 502


def test_create(client, db, course, files, spoken):
    picture = image(db, files)
    combos = [
        sides_of("word", back=("definition", "meaning")),
        PICTURE,
        sides_of("cloze", back=("cloze_other",)),
        sides_of("image", "cloze", back=("cloze_other",)),
    ]
    body = NEW | {"image_media_id": str(picture.id), "cards": combos, "personal_note": "메모"}
    response = client.post("/api/cards", json=body)
    assert response.status_code == 201
    cards = response.json()
    assert [{"front": c["front_parts"], "back": c["back_parts"]} for c in cards] == combos
    # 내용은 조각과 상관없이 모든 카드에 저장한다.
    saved = ("sentence", "cloze_front", "cloze_other", "personal_note", "definition_target")
    for c in cards:
        assert {key: c[key] for key in saved} == {key: body[key] for key in saved}
        assert c["shown_word"] == "perro"
    assert all(c["status"] == "new" and c["level"] == 1 and c["due_on"] is None for c in cards)
    assert all(c["word_audio_url"] and c["image_url"] for c in cards)
    assert [bool(c["sentence_audio_url"]) for c in cards] == [False, False, True, True]
    assert db.query(Sense).count() == 1
    assert db.query(Word).one().status == "learning"

    # 같은 단어는 다시 쓰고 뜻만 늘어난다.
    client.post("/api/cards", json=NEW)
    assert db.query(Word).count() == 1
    assert db.query(Sense).count() == 2


def test_same_save_twice_makes_cards_once(client, db, course):
    body = NEW | {"id": str(uuid4()), "cards": [LISTENING, CLOZE]}
    first, again = (client.post("/api/cards", json=body) for _ in range(2))
    assert first.status_code == again.status_code == 201
    assert {c["id"] for c in again.json()} == {c["id"] for c in first.json()}
    assert db.query(Card).count() == 2


def test_cards_work_while_storage_is_down(client, db, course, files, monkeypatch):
    def down():
        raise OSError("down")

    monkeypatch.setattr(storage, "_bucket", down)
    monkeypatch.setattr(storage, "signed_urls", REAL_SIGNED_URLS)
    body = NEW | {"image_media_id": str(image(db, files).id)}

    response = client.post("/api/cards", json=body)
    assert response.status_code == 201
    [card] = client.get("/api/today").json()["new_cards"]
    assert card["shown_word"] == "perro" and card["image_url"] is None
    assert card["image_media_id"] == body["image_media_id"]


def test_remove(client, db, make_card):
    card = make_card(status="active", level=2)
    sibling = make_card(sense=card.sense, front_parts=["definition"], status="graduated", level=7)
    word = card.sense.word
    log = {"answered_at": datetime.now(UTC), "correct": True, "used_korean": False}
    db.add(ReviewLog(user_id=USER, card_id=card.id, level_before=1, level_after=2, **log))
    db.commit()

    def status():
        db.refresh(word)
        return word.status

    def ids():
        return [c["id"] for c in client.get("/api/cards", params={"word_id": str(word.id)}).json()]

    # 졸업한 카드만 남으면 단어도 졸업한다.
    assert client.delete(f"/api/cards/{card.id}").status_code == 200
    assert status() == "graduated"
    assert ids() == [str(sibling.id)]
    assert client.get(f"/api/cards/{card.id}").status_code == 404
    assert client.delete(f"/api/cards/{card.id}").status_code == 404

    client.delete(f"/api/cards/{sibling.id}")
    assert (status(), ids()) == ("candidate", [])
    [shown] = client.get("/api/words").json()
    assert (shown["level"], shown["meaning_ko"]) == (None, "")
    assert (db.query(Card).count(), db.query(ReviewLog).count()) == (2, 1)


def test_removed_card_does_not_block_sibling(client, make_card):
    removed = make_card(front_parts=["definition"], status="removed")
    sibling = make_card(sense=removed.sense)
    url = f"/api/cards/{sibling.id}"
    assert client.patch(url, json={"definition_target": ""}).status_code == 200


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
    other = Card(
        user_id=uuid4(), sense=sense, front_parts=["audio"], back_parts=["word"], shown_word="chien"
    )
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
    card = client.post("/api/cards", json=NEW | {"image_media_id": str(picture.id)}).json()[0]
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
    ("parts", "field", "value", "audio"),
    [
        (LISTENING, "shown_word", "el gato", "word_audio_url"),
        (CLOZE, "sentence", "El can ladra.", "sentence_audio_url"),
    ],
)
def test_patch_text_renews_audio(client, db, course, files, spoken, parts, field, value, audio):
    card = client.post("/api/cards", json=NEW | {"cards": [parts]}).json()[0]
    old_path = card[audio].removeprefix("https://files.test/")
    files[old_path] = b"mp3"
    spoken.clear()

    changed = client.patch(f"/api/cards/{card['id']}", json={field: value}).json()
    assert changed[field] == value
    assert changed[audio] and changed[audio] != card[audio]
    assert spoken == [value]
    assert old_path not in files
    if field == "sentence":
        assert changed["word_audio_url"] == card["word_audio_url"]


def test_patch_parts_makes_sentence_audio(client, course, spoken):
    card = client.post("/api/cards", json=NEW).json()[0]
    assert card["sentence_audio_url"] is None
    spoken.clear()

    url = f"/api/cards/{card['id']}"
    changed = client.patch(url, json={"back_parts": ["word", "sentence"]}).json()
    assert changed["back_parts"] == ["word", "sentence"]
    assert changed["sentence_audio_url"]
    assert changed["word_audio_url"] == card["word_audio_url"]
    assert spoken == [NEW["sentence"]]


def test_patch_image_removes_only_unused(client, db, course, files):
    picture = image(db, files)
    cards = [sides_of("image", "definition"), LISTENING]
    body = NEW | {"cards": cards, "image_media_id": str(picture.id)}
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
    card = make_card(front_parts=["cloze"], cloze_front="El ____.", sentence="El perro.")
    url = f"/api/cards/{card.id}"
    assert client.patch(url, json={"cloze_front": "  "}).status_code == 422
    assert client.get(url).json()["cloze_front"] == "El ____."


def test_patch_brings_back_rework_card(client, db, make_card):
    card = make_card(status="rework", level=1, lapses=4)
    changed = client.patch(f"/api/cards/{card.id}", json={"personal_note": "새 단서"}).json()
    today = today_for(db.query(Profile).one())
    assert (changed["status"], changed["level"]) == ("active", 1)
    assert changed["due_on"] == today.isoformat()
    db.refresh(card)
    assert card.lapses == 0


def test_front_can_never_become_empty(client, make_card, db):
    cloze = make_card("ir", front_parts=["cloze"], cloze_front="Yo ____.", sentence="Yo voy.")
    url = f"/api/cards/{cloze.id}"
    assert client.patch(url, json={"cloze_front": "Yo voy"}).status_code == 422

    picture = make_card("gato", front_parts=["definition"])
    url = f"/api/cards/{picture.id}"
    assert client.patch(url, json={"definition_target": ""}).status_code == 422
    assert client.patch(url, json={"definition_target": "felino"}).status_code == 200

    # 다른 카드의 설명을 지워 형제 카드의 앞면이 비면 안 된다.
    sibling = Card(
        user_id=picture.user_id,
        sense=picture.sense,
        front_parts=["audio"],
        back_parts=["word"],
        shown_word="gato",
    )
    db.add(sibling)
    db.commit()
    url = f"/api/cards/{sibling.id}"
    response = client.patch(url, json={"definition_target": ""})
    assert response.status_code == 422
    assert "앞면" in response.json()["detail"]
    assert client.get(url).json()["definition_target"] == "felino"


def test_cloze_needs_a_blank(client, course):
    body = {"word": "ir", "sentence": "Yo voy.", "cloze_front": "Yo voy.", "cards": [CLOZE]}
    r = client.post("/api/cards", json=body)
    assert r.status_code == 422
    assert "빈칸(____)" in r.json()["detail"][0]["msg"]


def test_error_names_the_card(client, db, course):
    r = client.post("/api/cards", json=NEW | {"cards": [LISTENING, PICTURE]})
    assert r.status_code == 422
    assert "2번째 카드: 앞면에" in r.json()["detail"][0]["msg"]
    assert not db.query(Card).count()
