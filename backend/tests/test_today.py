from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import event

from app.api import reviews, today
from app.core.db import engine
from app.models import Course, Profile, ReviewLog, Sense, Word
from app.services import srs
from tests.conftest import USER

# 과거로 고정한다. API가 지금 시각으로 남기는 기록은 언제 돌려도 "오늘"이 된다.
TODAY = date(2026, 1, 10)
YESTERDAY = TODAY - timedelta(days=1)
START = srs.day_start(TODAY, "Asia/Seoul", 4)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    for module in (today, reviews):
        monkeypatch.setattr(module, "today_for", lambda profile: TODAY)


def log(db, card, hours: int):
    """하루 시작 시각에서 hours시간 떨어진 기록."""
    db.add(
        ReviewLog(
            id=uuid4(),
            user_id=USER,
            card_id=card.id,
            answered_at=START + timedelta(hours=hours),
            correct=True,
            used_korean=False,
            level_before=1,
            level_after=2,
        )
    )
    db.commit()


def get(client) -> dict:
    response = client.get("/api/today")
    assert response.status_code == 200, response.text
    return response.json()


def words(cards) -> list[str]:
    return [c["word"] for c in cards]


def limits(db, course, **values):
    db.query(Profile).filter_by(user_id=course.user_id).update(values)
    db.commit()


def test_review_limit_and_order(client, db, course, make_card):
    limits(db, course, daily_review_limit=2)
    make_card("uno", status="active", level=1, due_on=TODAY)
    make_card("dos", status="active", level=2, due_on=TODAY - timedelta(days=10))
    make_card("tres", status="active", level=5, due_on=TODAY - timedelta(days=30))
    make_card("luego", status="active", level=3, due_on=TODAY + timedelta(days=1))
    body = get(client)
    assert body["date"] == str(TODAY)
    assert words(body["reviews"]) == ["tres", "dos"]
    assert body["overdue_count"] == 2
    assert body["rework_count"] == 0


def test_answered_reviews_use_up_the_limit(client, db, course, make_card):
    limits(db, course, daily_review_limit=2)
    done = make_card("hecho", status="active", level=3, due_on=TODAY + timedelta(days=4))
    log(db, done, -24)
    log(db, done, 1)
    make_card("alto", status="active", level=4, due_on=TODAY)
    make_card("bajo", status="active", level=2, due_on=TODAY)
    assert len(get(client)["reviews"]) == 1


def test_overdue_stops_new_cards(client, make_card):
    make_card("nuevo")
    old = make_card("viejo", status="active", level=2, due_on=YESTERDAY)
    body = get(client)
    assert body["new_cards"] == []
    assert body["overdue_count"] == 1

    answer = {"id": str(uuid4()), "card_id": str(old.id), "correct": True, "used_korean": False}
    assert client.post("/api/reviews", json=answer).status_code == 200
    body = get(client)
    assert words(body["new_cards"]) == ["nuevo"]
    assert body["overdue_count"] == 0


def test_daily_new_limit(client, db, course, make_card):
    limits(db, course, daily_new_limit=2)
    started = make_card("abierto", status="active", level=2, due_on=TODAY + timedelta(days=2))
    log(db, started, 1)
    make_card("primero")
    make_card("segundo")
    assert words(get(client)["new_cards"]) == ["primero"]


def test_yesterdays_first_answer_is_not_started_today(client, db, course, make_card):
    limits(db, course, daily_new_limit=1)
    old = make_card("ayer", status="active", level=2, due_on=TODAY + timedelta(days=1))
    log(db, old, -1)
    make_card("nuevo")
    assert words(get(client)["new_cards"]) == ["nuevo"]


def test_wrong_card_comes_back_over_the_limit(client, db, course, make_card):
    limits(db, course, daily_review_limit=1)
    wrong = make_card("mal", status="active", level=3, due_on=TODAY)
    log(db, wrong, -24)
    answer = {"id": str(uuid4()), "card_id": str(wrong.id), "correct": False, "used_korean": False}
    assert client.post("/api/reviews", json=answer).status_code == 200
    make_card("otro", status="active", level=2, due_on=TODAY)
    body = get(client)
    # 틀린 카드가 상한 1장을 이미 썼어도 다시 나온다.
    assert words(body["reviews"]) == ["mal"]
    assert body["reviews"][0]["level"] == 1


def test_only_current_course_and_rework_count(client, db, course, make_card):
    make_card("mal", status="rework")
    other = Course(user_id=USER, language_code="fr-FR")
    word = Word(user_id=USER, course=other, lemma="chien", source="manual")
    sense = Sense(user_id=USER, word=word, definition_target="animal", meaning_ko="개")
    make_card("chien", sense=sense, status="active", level=2, due_on=YESTERDAY)
    make_card("chat", sense=sense, status="rework")
    body = get(client)
    assert body["reviews"] == []
    assert body["overdue_count"] == 0
    assert body["rework_count"] == 1


def test_courses_match_today_for_each_language(client, db, course, make_card):
    limits(db, course, daily_new_limit=2, daily_review_limit=2)
    for lemma in ("uno", "dos", "tres"):
        make_card(lemma)
    done = make_card("hecho", status="active", level=3, due_on=TODAY + timedelta(days=4))
    log(db, done, -24)
    log(db, done, 1)
    make_card("hoy", status="active", level=2, due_on=TODAY)
    make_card("tambien", status="active", level=2, due_on=TODAY)
    other = Course(user_id=USER, language_code="fr-FR")
    word = Word(user_id=USER, course=other, lemma="chien", source="manual")
    sense = Sense(user_id=USER, word=word, definition_target="animal", meaning_ko="개")
    make_card("chien", sense=sense, status="active", level=2, due_on=YESTERDAY)
    make_card("chat", sense=sense)
    db.add(Course(user_id=uuid4(), language_code="de-DE"))
    db.commit()

    counts = client.get("/api/courses").json()
    assert [c["language_code"] for c in counts] == ["es-ES", "fr-FR"]
    # 스페인어는 복습 1장과 새 카드 2장, 프랑스어는 밀린 카드가 있어 새 카드가 없다.
    assert [c["today_count"] for c in counts] == [3, 1]
    for row in counts:
        client.patch("/api/settings", json={"language_code": row["language_code"]})
        body = get(client)
        assert len(body["reviews"]) + len(body["new_cards"]) == row["today_count"]


def test_no_course_means_no_courses(client):
    response = client.get("/api/courses")
    assert response.status_code == 200
    assert response.json() == []


def test_few_queries(client, make_card):
    """DB가 멀면 오가는 횟수만큼 느려진다. 카드에 딸린 것을 따로 읽지 않는지 본다."""
    make_card("viejo", status="active", level=2, due_on=TODAY)
    make_card("nuevo")
    queries = []

    def count(conn, cursor, statement, *_):
        queries.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        today = get(client)
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert words(today["reviews"] + today["new_cards"]) == ["viejo", "nuevo"]
    assert len(queries) == 5  # 설정, 오늘 답한 기록, 복습 카드, 새 카드, 고칠 카드 수
