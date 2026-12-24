from uuid import uuid4

from app.models import Course, Profile, Word


def patch(client, **body):
    return client.patch("/api/settings", json=body)


def test_defaults(client):
    assert client.get("/api/settings").json() == {
        "language_code": None,
        "tts_voice": "Kore",
        "daily_new_limit": 10,
        "daily_review_limit": 100,
    }


def test_voice_needs_language(client):
    assert patch(client, tts_voice="Puck", daily_new_limit=3).status_code == 409
    assert client.get("/api/settings").json()["daily_new_limit"] == 10


def test_limits_without_language(client):
    body = patch(client, daily_new_limit=0, daily_review_limit=50).json()

    assert (body["language_code"], body["daily_new_limit"], body["daily_review_limit"]) == (
        None,
        0,
        50,
    )


def test_switch_language_keeps_words_and_voice(client):
    assert patch(client, language_code="es-ES", tts_voice="Puck").json()["tts_voice"] == "Puck"
    client.post("/api/words", json={"lemma": "casa"})

    assert patch(client, language_code="fr-FR").json()["tts_voice"] == "Kore"
    assert client.get("/api/words").json() == []

    body = patch(client, language_code="es-ES").json()
    assert (body["language_code"], body["tts_voice"]) == ("es-ES", "Puck")
    assert [w["lemma"] for w in client.get("/api/words").json()] == ["casa"]
    assert client.get("/api/settings").json() == body


def test_export_only_mine(client, db, make_card):
    make_card("perro")
    other = uuid4()
    course = Course(user_id=other, language_code="es-ES")
    db.add(Profile(user_id=other, course=course))
    db.add(Word(user_id=other, course=course, lemma="ajeno", source="manual"))
    db.commit()

    data = client.get("/api/export").json()

    assert set(data) == {
        "courses",
        "profiles",
        "words",
        "senses",
        "media",
        "cards",
        "review_logs",
    }
    assert [w["lemma"] for w in data["words"]] == ["perro"]
    assert len(data["courses"]) == len(data["profiles"]) == len(data["cards"]) == 1
    assert str(other) not in str(data)
