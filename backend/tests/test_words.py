from uuid import uuid4

from app.models import Course, Word
from tests.conftest import USER


def add(db, course, lemma, freq_rank=None, status="candidate", user_id=USER):
    db.add(
        Word(
            user_id=user_id,
            course=course,
            lemma=lemma,
            freq_rank=freq_rank,
            status=status,
            source="manual",
        )
    )
    db.commit()


def lemmas(client, **params):
    return [w["lemma"] for w in client.get("/api/words", params=params).json()]


def test_no_course(client):
    assert client.get("/api/words").status_code == 409


def test_list_order_filter_and_page(client, db, course):
    add(db, course, "zorro")
    add(db, course, "gato", 20)
    add(db, course, "casa", 10, status="learning")
    add(db, course, "árbol")
    add(db, course, "100%")
    other = uuid4()
    add(db, Course(user_id=other, language_code="es-ES"), "ajeno", 1, user_id=other)

    assert lemmas(client)[:2] == ["casa", "gato"]
    assert set(lemmas(client)[2:]) == {"100%", "zorro", "árbol"}
    assert lemmas(client, status="learning") == ["casa"]
    assert lemmas(client, q="GAT") == ["gato"]
    assert lemmas(client, q="%") == ["100%"]
    assert lemmas(client, q="_") == []
    assert lemmas(client, offset=1, limit=1) == ["gato"]


def test_add_word_twice(client, course):
    first = client.post("/api/words", json={"lemma": " casa "})
    again = client.post("/api/words", json={"lemma": "casa"})

    assert first.status_code == again.status_code == 201
    assert first.json() == again.json()
    assert first.json()["source"] == "manual"
    assert first.json()["freq_rank"] > 0
    assert lemmas(client) == ["casa"]


def test_import_text(client, db, course):
    add(db, course, "casa")
    res = client.post("/api/words/import", json={"text": "La casa, la casa y 42 gatos xqzvbn."})
    words = {w["lemma"]: w for w in client.get("/api/words").json()}

    assert res.json() == {"added": len(words) - 1}
    assert words["gato"]["source"] == "text"
    assert words["gato"]["status"] == "candidate"
    assert words["gato"]["freq_rank"] > 0
    assert words["casa"]["source"] == "manual"
    assert words["xqzvbn"]["freq_rank"] is None
    assert client.post("/api/words/import", json={"text": "casa 42"}).json() == {"added": 0}
    assert client.post("/api/words/import", json={"text": "42 !"}).json() == {"added": 0}


def test_import_top_n(client, course):
    added = client.post("/api/words/import", json={"top_n": 2000}).json()["added"]
    first = client.get("/api/words", params={"limit": 1}).json()[0]

    assert 0 < added <= 2000
    assert first["source"] == "frequency"
    assert client.post("/api/words/import", json={"top_n": 2000}).json() == {"added": 0}


def test_import_nothing(client, course):
    assert client.post("/api/words/import", json={}).status_code == 422
