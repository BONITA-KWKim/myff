import json
import logging
from types import SimpleNamespace

import httpx2
import pytest
from google.genai.errors import ServerError

from app.services import ai

SENSE = {
    "part_of_speech": "sustantivo",
    "definition_target": "animal que ladra",
    "meaning_ko": "개",
    "sentence": "El perro ladra.",
    "cloze_front": "El ____ ladra.",
    "cloze_other": "El perro ____.",
    "image_query": "perro en el parque",
}
GOOD = json.dumps({"senses": [SENSE]})
BUSY = ServerError(503, {"error": {"message": "high demand", "status": "UNAVAILABLE"}})


@pytest.fixture
def gemini(monkeypatch):
    """answers에 넣은 답(또는 예외)을 차례로 돌려주는 가짜 Gemini."""
    fake = SimpleNamespace(answers=[], calls=[])

    class Client:
        def __init__(self, **options):
            fake.options = options
            self.models = self

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def generate_content(self, **request):
            fake.calls.append(request)
            answer = fake.answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return SimpleNamespace(text=answer, usage_metadata=None)

    monkeypatch.setattr(ai.genai, "Client", Client)
    monkeypatch.setattr(ai, "BUSY_WAIT_SECONDS", 0)
    return fake


def test_draft(gemini):
    gemini.answers = [GOOD]
    assert ai.draft_senses("perro", "es-ES").senses[0].meaning_ko == "개"
    assert gemini.options["http_options"].timeout == 30_000
    config = gemini.calls[0]["config"]
    assert config.response_mime_type == "application/json"
    assert config.response_json_schema == ai.CardDraft.model_json_schema()
    assert "perro" in gemini.calls[0]["contents"]
    assert "met the word" not in gemini.calls[0]["contents"]


def test_draft_with_the_sentence_it_came_from(gemini):
    gemini.answers = [GOOD]
    ai.draft_senses("banco", "es-ES", "Se sentó en un {banco} del parque.")
    assert "Se sentó en un {banco} del parque." in gemini.calls[0]["contents"]


@pytest.mark.parametrize(
    "bad",
    [
        None,
        "not json",
        json.dumps({"senses": [SENSE | {"cloze_front": "sin hueco"}]}),
        json.dumps({"senses": [SENSE, SENSE | {"meaning_ko": "ΔΕΒΕΙΔ"}]}),
    ],
    ids=["empty", "not-json", "no-blank", "not-korean"],
)
def test_bad_answer_is_asked_once_more(gemini, bad):
    gemini.answers = [bad, GOOD]
    assert ai.draft_senses("perro", "es-ES").senses
    assert len(gemini.calls) == 2


def test_meaning_in_plain_latin_letters_is_accepted(gemini):
    gemini.answers = [json.dumps({"senses": [SENSE | {"meaning_ko": "CD"}]})]
    assert ai.draft_senses("cedé", "es-ES").senses


def test_missing_other_blank_is_accepted(gemini):
    gemini.answers = [json.dumps({"senses": [SENSE | {"cloze_other": "sin hueco"}]})]
    assert ai.draft_senses("perro", "es-ES").senses


def test_two_bad_answers_fail(gemini):
    gemini.answers = ["{}", "{}", GOOD]
    with pytest.raises(ai.AiError):
        ai.draft_senses("perro", "es-ES")
    assert len(gemini.calls) == 2


def test_busy_gemini_is_asked_once_more(gemini):
    gemini.answers = [BUSY, GOOD]
    assert ai.draft_senses("perro", "es-ES").senses
    assert len(gemini.calls) == 2


def test_busy_twice_fails(gemini):
    gemini.answers = [BUSY, BUSY, GOOD]
    with pytest.raises(ai.AiError):
        ai.draft_senses("perro", "es-ES")
    assert len(gemini.calls) == 2


def test_network_error_is_not_retried(gemini):
    gemini.answers = [httpx2.ConnectError("down"), GOOD]
    with pytest.raises(ai.AiError):
        ai.draft_senses("perro", "es-ES")
    assert len(gemini.calls) == 1


def test_token_usage_is_logged_in_the_running_app():
    assert ai.log.isEnabledFor(logging.INFO)
