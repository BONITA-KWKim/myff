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


def hide(client, language_code, hidden=True):
    return client.patch(f"/api/courses/{language_code}", json={"hidden": hidden})


def hidden_of(courses):
    return {c["language_code"]: c["hidden"] for c in courses}


def test_hide_course_keeps_words_until_picked_again(client):
    patch(client, language_code="es-ES")
    client.post("/api/words", json={"lemma": "casa"})
    patch(client, language_code="fr-FR")

    assert hidden_of(hide(client, "es-ES").json()) == {"es-ES": True, "fr-FR": False}
    assert hidden_of(client.get("/api/courses").json()) == {"es-ES": True, "fr-FR": False}

    patch(client, language_code="es-ES")
    assert hidden_of(client.get("/api/courses").json()) == {"es-ES": False, "fr-FR": False}
    assert [w["lemma"] for w in client.get("/api/words").json()] == ["casa"]


def test_cannot_hide_current_or_missing_course(client):
    patch(client, language_code="es-ES")

    assert hide(client, "es-ES").status_code == 409
    assert hide(client, "fr-FR").status_code == 404
    assert hidden_of(client.get("/api/courses").json()) == {"es-ES": False}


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
