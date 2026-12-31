from uuid import uuid4

from app.models import Card, Course, Media, Sense, Word
from app.services import storage, words
from tests.conftest import USER


def add(db, course, lemma, freq_rank=None, status="candidate", user_id=USER, source="manual"):
    db.add(
        Word(
            user_id=user_id,
            course=course,
            lemma=lemma,
            freq_rank=freq_rank,
            status=status,
            source=source,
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


def test_case_does_not_split_a_word(client, db, course):
    add(db, course, "perro")
    assert client.post("/api/words", json={"lemma": "Perro"}).json()["lemma"] == "perro"
    assert lemmas(client) == ["perro"]

    # 독일어는 대문자로 뜻이 갈린다.
    client.patch("/api/settings", json={"language_code": "de-DE"})
    for lemma in ("essen", "Essen"):
        client.post("/api/words", json={"lemma": lemma})
    assert set(lemmas(client)) == {"essen", "Essen"}


def test_remove_word(client, db, course, make_card):
    word = client.post("/api/words", json={"lemma": "pero"}).json()
    url = f"/api/words/{word['id']}"
    assert client.delete(url).status_code == 200
    assert lemmas(client) == sets(client) == []
    assert client.delete(url).status_code == 404
    # 다시 넣으면 돌아온다.
    assert client.post("/api/words", json={"lemma": "pero"}).json() == word

    card = make_card("perro")
    assert client.delete(f"/api/words/{card.sense.word_id}").status_code == 409
    other = Course(user_id=uuid4(), language_code="es-ES")
    add(db, other, "ajeno", user_id=other.user_id)
    foreign = db.query(Word).filter_by(lemma="ajeno").one()
    assert client.delete(f"/api/words/{foreign.id}").status_code == 404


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


def sets(client):
    return client.get("/api/words/sets").json()


def set_lemmas(client, word_set):
    params = {"source": word_set["source"], "offset": word_set["offset"], "limit": 60}
    if word_set["added_at"]:
        params["added_at"] = word_set["added_at"]
    return lemmas(client, **params)


def test_sets_empty(client, course):
    assert sets(client) == []


def test_sets_cut_and_order(client, db, course):
    add(db, course, "mío")
    for i in range(61):
        status = "learning" if i == 60 else "candidate"
        add(db, course, f"w{i:02}", i + 1, status=status, source="frequency")
    add(db, course, "texto", source="text")
    other = uuid4()
    theirs = Course(user_id=other, language_code="es-ES")
    add(db, theirs, "ajeno", 1, user_id=other, source="frequency")
    add(db, Course(user_id=USER, language_code="fr-FR"), "autre", 1, source="frequency")

    result = sets(client)

    assert [(s["source"], s["offset"], len(s["statuses"])) for s in result] == [
        ("frequency", 0, 60),
        ("frequency", 60, 1),
        ("text", 0, 1),
        ("manual", 0, 1),
    ]
    assert result[1]["statuses"] == ["learning"]
    assert [s["added_at"] is None for s in result] == [True, True, False, True]
    assert set_lemmas(client, result[0]) == [f"w{i:02}" for i in range(60)]
    assert set_lemmas(client, result[1]) == ["w60"]
    assert not {"ajeno", "autre"} & set(lemmas(client, limit=200))


def test_text_sets(client, db, course):
    add(db, course, "casa")
    client.post("/api/words/import", json={"text": "casa gato perro"})
    client.post("/api/words/import", json={"text": "gato luna sol"})
    db.query(Word).filter(Word.lemma == "sol").update({"status": "learning"})
    db.commit()

    result = sets(client)

    assert [s["source"] for s in result] == ["text", "text", "manual"]
    newest, oldest, manual = result
    assert set(set_lemmas(client, newest)) == {"luna", "sol"}
    assert set(set_lemmas(client, oldest)) == {"gato", "perro"}
    assert set_lemmas(client, manual) == ["casa"]
    status = {w["lemma"]: w["status"] for w in client.get("/api/words").json()}
    assert [status[w] for w in set_lemmas(client, newest)] == newest["statuses"]


def test_hide_fragments(client, db, course):
    add(db, course, "l", 1, source="text")
    add(db, course, "qu", 2, source="frequency")
    add(db, course, "j", 3)
    add(db, course, "s", 4, status="learning", source="text")

    assert lemmas(client) == ["j", "s"]
    assert [(s["source"], s["statuses"]) for s in sets(client)] == [
        ("text", ["learning"]),
        ("manual", ["candidate"]),
    ]


def test_fragments_not_imported(client, course):
    assert client.post("/api/words/import", json={"text": "t qu d casa"}).json() == {"added": 1}
    assert lemmas(client) == ["casa"]
    assert client.post("/api/words", json={"lemma": "t"}).status_code == 201
    assert lemmas(client) == ["casa", "t"]


def test_polish_words_survive(client, db):
    assert not {"w", "z"} & words.fragments("pl-PL")
    assert "w" in words.lemmas_from_text("w domu", "pl-PL")
    assert "w" not in words.lemmas_from_text("w domu", "es-ES")


def test_card_info(client, db, course, make_card, monkeypatch):
    signed = []
    monkeypatch.setattr(
        storage,
        "signed_urls",
        lambda paths: signed.append(set(paths)) or {p: f"https://files.test/{p}" for p in paths},
    )

    def image(**where):
        return Media(user_id=USER, kind="image", **where)

    first = make_card("perro", level=3)
    first.sense.meaning_ko = ""
    db.commit()
    sense = Sense(user_id=USER, word=first.sense.word, definition_target="", meaning_ko="개")
    pexels = image(source_url="https://images.pexels.com/1.jpg")
    parts = {"front_parts": ["image"], "back_parts": ["word"], "shown_word": "x"}
    db.add(Card(user_id=USER, sense=sense, level=2, image=pexels, **parts))
    db.commit()
    make_card("gato", image=image(storage_path="img/gato.png"))
    make_card("luna", image=image(storage_path="img/luna.png"))
    add(db, course, "sol")

    found = {w["lemma"]: w for w in client.get("/api/words").json()}

    info = {k: (w["level"], w["meaning_ko"], w["image_url"]) for k, w in found.items()}
    assert info == {
        "perro": (2, "개", "https://images.pexels.com/1.jpg"),
        "gato": (1, "뜻", "https://files.test/img/gato.png"),
        "luna": (1, "뜻", "https://files.test/img/luna.png"),
        "sol": (None, "", None),
    }
    assert signed == [{"img/gato.png", "img/luna.png"}]
    signed.clear()
    assert lemmas(client, q="gat") == ["gato"]
    assert signed == [{"img/gato.png"}]


def sentences(client):
    found = client.get("/api/words", params={"limit": 200}).json()
    return {w["lemma"]: w["sentence"] for w in found}


def test_sentences_from_text():
    text = 'El gato duerme. "¿Dónde está?" El perro corre\nLa luna brilla… (El sol sale.) Fin ya'
    found = words.lemmas_from_text(text, "es-ES")

    assert found["gato"] == "El gato duerme."
    assert found["dónde"] == '"¿Dónde está?"'
    assert found["perro"] == "El perro corre"
    assert found["luna"] == "La luna brilla…"
    assert found["sol"] == "(El sol sale.)"
    french = words.lemmas_from_text("« Tu viens ? » Il dort.", "fr-FR")
    assert french["venir"] == "« Tu viens ? »"
    japanese = words.lemmas_from_text("猫 が いる。犬 も いる。", "ja-JP")
    # 。 바로 뒤에서 자른다. 뽑히는 단어는 전처럼 띄어쓰기로만 나눈다.
    assert (japanese["猫"], japanese["も"]) == ("猫 が いる。", "犬 も いる。")
    assert list(japanese) == ["猫", "が", "いる。犬", "も", "いる。"]


def test_no_sentence_for_word_list_or_long_text():
    assert set(words.lemmas_from_text("gato\nperro,\nluna.", "es-ES").values()) == {""}
    # 제목처럼 혼자 나온 뒤 문장에 나오면 그 문장을 쓴다.
    assert words.lemmas_from_text("Gato\nEl gato duerme.", "es-ES")["gato"] == "El gato duerme."
    long = "casa " * words.MAX_SENTENCE
    assert words.lemmas_from_text(long, "es-ES") == {"casa": ""}


def test_import_fills_empty_sentence(client, db, course):
    add(db, course, "casa", status="learning")
    add(db, course, "sol", status="removed")
    first = client.post("/api/words/import", json={"text": "La casa y el gato."}).json()
    again = client.post("/api/words/import", json={"text": "Mi gato y mi perro. El sol."}).json()

    found = sentences(client)
    assert first == {"added": len(found) - 3}  # casa는 있던 단어, mi·perro는 두 번째에 들어왔다.
    assert again == {"added": 2}
    assert found["casa"] == found["gato"] == "La casa y el gato."
    assert found["perro"] == "Mi gato y mi perro."
    casa = db.query(Word).filter_by(lemma="casa").one()
    assert (casa.status, casa.source) == ("learning", "manual")
    sol = db.query(Word).filter_by(lemma="sol").one()
    assert (sol.status, sol.sentence) == ("removed", "El sol.")


def test_frequency_import_keeps_sentences(client, db, course):
    client.post("/api/words/import", json={"text": "La casa es grande."})
    before = sentences(client)
    client.post("/api/words/import", json={"top_n": 2000})

    db_sentences = {w.lemma: w.sentence for w in db.query(Word)}
    assert {w: db_sentences[w] for w in before} == before
    assert {s for w, s in db_sentences.items() if w not in before} == {""}


def test_known_words(client, db, course):
    add(db, course, "casa")
    add(db, course, "gato", status="learning")
    other = uuid4()
    add(db, Course(user_id=other, language_code="es-ES"), "ajeno", user_id=other)
    ids = {w.lemma: str(w.id) for w in db.query(Word)}
    every = [*ids.values(), str(uuid4())]

    def statuses():
        db.expire_all()
        return {w.lemma: w.status for w in db.query(Word)}

    res = client.patch("/api/words", json={"known": every})
    assert (res.status_code, res.json()) == (200, None)
    assert statuses() == {"casa": "known", "gato": "learning", "ajeno": "candidate"}
    assert sets(client)[0]["statuses"] == ["known", "learning"]

    # 글을 넣어도 후보로 돌아오지 않는다.
    assert client.post("/api/words/import", json={"text": "casa"}).json() == {"added": 0}
    assert statuses()["casa"] == "known"

    client.patch("/api/words", json={"candidate": every})
    assert statuses() == {"casa": "candidate", "gato": "learning", "ajeno": "candidate"}

    # 손으로 다시 넣으면 후보가 되고, 아는 단어는 뺄 수도 있다.
    client.patch("/api/words", json={"known": [ids["casa"]]})
    assert client.post("/api/words", json={"lemma": "casa"}).json()["status"] == "candidate"
    client.patch("/api/words", json={"known": [ids["casa"]]})
    assert client.delete(f"/api/words/{ids['casa']}").status_code == 200
    assert statuses()["casa"] == "removed"
