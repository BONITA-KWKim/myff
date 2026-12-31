import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select

from app.api import reviews
from app.models import Card, ReviewLog
from app.services import srs
from tests.conftest import USER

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


def answer_then_undo(client, card, **kwargs):
    sent = body(card.id, **kwargs)
    assert client.post("/api/reviews", json=sent).status_code == 200
    return client.delete(f"/api/reviews/{sent['id']}"), sent


def state(card, status, level, due_on) -> dict:
    return {"card_id": str(card.id), "status": status, "level": level, "due_on": due_on}


@pytest.fixture
def reviewed(db, make_card):
    """앞선 답이 하나 있는 복습 카드를 만든다."""

    def make(**card) -> Card:
        row = make_card(**{"status": "active", "due_on": TODAY, **card})
        db.add(
            ReviewLog(
                id=uuid4(),
                user_id=USER,
                card_id=row.id,
                answered_at=datetime(2026, 1, 1, tzinfo=UTC),
                correct=True,
                used_korean=False,
                level_before=1,
                level_after=row.level,
            )
        )
        db.commit()
        return row

    return make


def test_undo_correct_answer(client, db, reviewed):
    card = reviewed(level=3)
    response, sent = answer_then_undo(client, card)
    assert response.status_code == 200, response.text
    assert response.json() == state(card, "active", 3, str(TODAY))
    assert log_count(db) == 2  # 기록은 지우지 않는다.
    assert db.get(ReviewLog, UUID(sent["id"])).undone


@pytest.mark.parametrize(
    "level,lapses", [(3, 1), (3, 3), (1, 0)], ids=["lapse", "rework", "first-level"]
)
def test_undo_wrong_answer(client, db, reviewed, level, lapses):
    card = reviewed(level=level, lapses=lapses)
    response, _ = answer_then_undo(client, card, correct=False)
    assert response.json() == state(card, "active", level, str(TODAY))
    db.refresh(card)
    assert card.lapses == lapses


def test_undo_first_answer_makes_the_card_new(client, make_card):
    card = make_card()
    response, _ = answer_then_undo(client, card)
    assert response.json() == state(card, "new", 1, None)


def test_undo_graduation(client, db, reviewed):
    card = reviewed(level=7)
    response, _ = answer_then_undo(client, card)
    assert response.json() == state(card, "active", 7, str(TODAY))
    db.refresh(card.sense.word)
    assert card.sense.word.status == "learning"


def test_undo_twice_and_resend(client, db, reviewed):
    card = reviewed(level=3, lapses=1)
    first, sent = answer_then_undo(client, card, correct=False)
    again = client.delete(f"/api/reviews/{sent['id']}")
    assert again.status_code == 200
    assert again.json() == first.json()
    # 되돌린 답이 다시 와도 반영하지 않는다.
    assert client.post("/api/reviews", json=sent).json() == first.json()
    assert log_count(db) == 2
    db.refresh(card)
    assert card.lapses == 1


def test_undo_older_answer_is_409(client, make_card):
    card = make_card()
    old = body(card.id, correct=False)  # 틀리면 오늘 다시 답할 수 있다.
    client.post("/api/reviews", json=old)
    client.post("/api/reviews", json=body(card.id))
    assert client.delete(f"/api/reviews/{old['id']}").status_code == 409


@pytest.mark.parametrize("change", [{"status": "removed"}, {"level": 1}], ids=["removed", "level"])
def test_undo_changed_card_is_409(client, db, reviewed, change):
    card = reviewed(level=3)
    sent = body(card.id)
    client.post("/api/reviews", json=sent)
    db.refresh(card)
    for name, value in change.items():
        setattr(card, name, value)
    db.commit()
    assert client.delete(f"/api/reviews/{sent['id']}").status_code == 409
    assert not db.get(ReviewLog, UUID(sent["id"])).undone


def test_undo_others_or_unknown_is_404(client, db, make_card):
    card = make_card(user_id=uuid4(), status="active", level=2, due_on=TODAY)
    log = ReviewLog(
        id=uuid4(),
        user_id=card.user_id,
        card_id=card.id,
        answered_at=datetime(2026, 1, 1, tzinfo=UTC),
        correct=True,
        used_korean=False,
        level_before=1,
        level_after=2,
    )
    db.add(log)
    db.commit()
    assert client.delete(f"/api/reviews/{log.id}").status_code == 404
    assert client.delete(f"/api/reviews/{uuid4()}").status_code == 404
    db.refresh(log)
    assert not log.undone


def test_undo_at_the_same_time(client, db, reviewed, monkeypatch):
    card = reviewed(level=3, lapses=2)
    sent = body(card.id, correct=False)
    client.post("/api/reviews", json=sent)
    real = reviews.today_for

    def slow(profile):
        time.sleep(0.3)  # 두 요청이 확실히 겹치게 한다.
        return real(profile)

    monkeypatch.setattr(reviews, "today_for", slow)
    barrier = Barrier(2)

    def undo(_):
        barrier.wait()
        return client.delete(f"/api/reviews/{sent['id']}")

    with ThreadPoolExecutor(2) as pool:
        first, second = pool.map(undo, range(2))
    assert first.status_code == second.status_code == 200
    db.refresh(card)
    assert card.lapses == 2
