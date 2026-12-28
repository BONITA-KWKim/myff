import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models import Media
from app.services import tts


@pytest.fixture
def calls(monkeypatch) -> list[tuple[str, str, str]]:
    """Google TTS 대신 부른 내용을 적어 둔다."""
    made = []

    def fake(text, language_code, voice):
        made.append((text, language_code, voice))
        return b"mp3"

    monkeypatch.setattr(settings, "tts_enabled", True)
    monkeypatch.setattr(tts, "_synthesize", fake)
    return made


def test_cloze_gets_word_and_sentence_once(db, make_card, files, calls):
    card = make_card("perro", front_parts=["cloze"], cloze_front="El ____.", sentence="El perro.")

    tts.attach_audio(db, card)
    tts.attach_audio(db, card)

    assert [c[0] for c in calls] == ["perro", "El perro."]
    assert calls[0][1:] == ("es-ES", "es-ES-Chirp3-HD-Kore")
    assert card.word_audio.storage_path.startswith("audio/")
    assert card.sentence_audio.char_count == len("El perro.")
    assert set(files) == {card.word_audio.storage_path, card.sentence_audio.storage_path}


def test_same_text_shares_media(db, course, make_card, calls):
    first = make_card("gato")
    tts.attach_audio(db, first)
    second = make_card("felino", shown_word="gato")
    tts.attach_audio(db, second)

    assert len(calls) == 1
    assert second.word_audio_id == first.word_audio_id
    assert second.sentence_audio_id is None


def test_disabled(db, make_card, files):
    card = make_card()
    tts.attach_audio(db, card)
    assert card.word_audio is None and not files


def test_failure_leaves_empty(db, make_card, calls, monkeypatch):
    def fail(*args):
        raise RuntimeError("down")

    monkeypatch.setattr(tts, "_synthesize", fail)
    card = make_card()
    tts.attach_audio(db, card)

    assert card.word_audio is None
    assert db.scalars(select(Media)).all() == []


def test_monthly_limit(db, make_card, calls):
    card = make_card("perro")
    used = tts.MONTHLY_CHARS - len("perro") + 1
    db.add(Media(user_id=card.user_id, kind="audio", char_count=used))
    db.commit()

    tts.attach_audio(db, card)

    assert card.word_audio is None and not calls
