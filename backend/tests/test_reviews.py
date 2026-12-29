import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Barrier
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.api import reviews
from app.models import ReviewLog
from app.services import srs

TODAY = date(2026, 1, 10)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(reviews, "today_for", lambda profile: TODAY)


def body(card_id, correct=True, used_korean=False) -> dict:
    return {
        "id": str(uuid4()),
        "card_id": str(card_id),
        "correct": correct,
        "used_korean": used_korean,
    }


def log_count(db) -> int:
    return db.scalar(select(func.count()).select_from(ReviewLog))


def test_answer_updates_card_and_logs(client, db, make_card):
    card = make_card()
    response = client.post("/api/reviews", json=body(card.id))
    assert response.status_code == 200, response.text
    assert response.json() == {
        "card_id": str(card.id),
        "status": "active",
        "level": 2,
        "due_on": str(TODAY + timedelta(days=2)),
    }
    log = db.scalars(select(ReviewLog)).one()
    assert (log.level_before, log.level_after) == (1, 2)


def test_same_id_twice(client, db, make_card):
    card = make_card()
    wrong = body(card.id, correct=False)  # 틀리면 오늘 다시 나오므로 id로만 걸러야 한다.
    first = client.post("/api/reviews", json=wrong).json()
    assert client.post("/api/reviews", json=wrong).json() == first
    assert log_count(db) == 1


def test_same_id_at_the_same_time(client, db, make_card, monkeypatch):
    card = make_card(status="active", level=2, due_on=TODAY)
    answer = body(card.id, correct=False)
    real = srs.answer

    def slow(*args):
        time.sleep(0.3)  # 두 요청이 확실히 겹치게 한다.
        return real(*args)

    monkeypatch.setattr(srs, "answer", slow)
    barrier = Barrier(2)

    def post(_):
        barrier.wait()
        return client.post("/api/reviews", json=answer)

    with ThreadPoolExecutor(2) as pool:
        first, second = pool.map(post, range(2))
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert log_count(db) == 1
    db.refresh(card)
    assert card.lapses == 1


@pytest.mark.parametrize(
    "state",
    [
        {"status": "graduated", "level": 7},
        {"status": "rework"},
        {"status": "removed"},
        {"status": "active", "level": 3, "due_on": TODAY + timedelta(days=1)},
    ],
    ids=["graduated", "rework", "removed", "not-due"],
)
def test_stale_answer_from_another_device(client, db, make_card, state):
    card = make_card(**state)
    response = client.post("/api/reviews", json=body(card.id, correct=False))
    assert response.status_code == 200
    assert response.json()["status"] == state["status"]
    assert response.json()["level"] == state.get("level", 1)
    assert log_count(db) == 0


def test_others_card_is_404(client, db, make_card):
    card = make_card(user_id=uuid4())
    assert client.post("/api/reviews", json=body(card.id)).status_code == 404
    assert client.post("/api/reviews", json=body(uuid4())).status_code == 404
    assert log_count(db) == 0


def test_word_graduates_with_its_last_card(client, db, make_card):
    first = make_card(status="active", level=7, due_on=TODAY)
    second = make_card(sense=first.sense, status="active", level=7, due_on=TODAY)
    word = first.sense.word

    assert client.post("/api/reviews", json=body(first.id)).json()["status"] == "graduated"
    db.refresh(word)
    assert word.status == "learning"

    client.post("/api/reviews", json=body(second.id))
    db.refresh(word)
    assert word.status == "graduated"
