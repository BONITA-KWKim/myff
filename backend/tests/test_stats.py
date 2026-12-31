from datetime import date, timedelta
from uuid import uuid4

import pytest

from app.api import stats
from app.models import Course, ReviewLog, Sense, Word
from app.services import srs
from tests.conftest import USER

TODAY = date(2026, 1, 10)
START = srs.day_start(TODAY, "Asia/Seoul", 4)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(stats, "today_for", lambda profile: TODAY)


@pytest.fixture
def french(db, course) -> Sense:
    """지금 배우지 않는 언어의 뜻."""
    other = Course(user_id=USER, language_code="fr-FR")
    word = Word(user_id=USER, course=other, lemma="chien", status="graduated", source="manual")
    sense = Sense(user_id=USER, word=word, definition_target="animal", meaning_ko="개")
    db.add(sense)
    db.commit()
    return sense


def log(db, card, at, user_id=USER, **answer):
    defaults = {"correct": True, "used_korean": False, "level_before": 1, "level_after": 2}
    db.add(
        ReviewLog(
            id=uuid4(),
            user_id=user_id,
            card_id=card.id,
            answered_at=at,
            **{**defaults, **answer},
        )
    )
    db.commit()


def get(client) -> dict:
    response = client.get("/api/stats")
    assert response.status_code == 200, response.text
    return response.json()


def test_levels(client, make_card, french):
    make_card("nuevo")
    make_card("uno", status="active", level=1, due_on=TODAY)
    make_card("siete", status="active", level=7, due_on=TODAY)
    make_card("fin", status="graduated", level=7)
    make_card("mal", status="rework")
    make_card("chien", sense=french, status="active", level=3, due_on=TODAY)
    assert get(client)["levels"] == [2, 0, 0, 0, 0, 0, 1]


def test_upcoming_boundaries(client, make_card, french):
    for days in (0, 1, 13, 14):
        due = TODAY + timedelta(days=days)
        make_card(f"d{days}", status="active", level=2, due_on=due)
    tomorrow = TODAY + timedelta(days=1)
    make_card("chien", sense=french, status="active", level=2, due_on=tomorrow)
    assert get(client)["upcoming"] == [1] + [0] * 11 + [1]


def test_history(client, db, make_card, french):
    card = make_card("uno")
    other = make_card("chien", sense=french)
    log(db, card, START - timedelta(hours=1))  # 어제
    log(db, card, START)  # 오늘
    log(db, other, START + timedelta(hours=1))  # 다른 언어도 센다
    first = START - timedelta(days=83)
    log(db, card, first)
    log(db, card, first - timedelta(seconds=1))  # 84일 밖
    log(db, card, START, user_id=uuid4())
    log(db, card, START + timedelta(hours=2), undone=True)
    history = get(client)["history"]
    assert history == [1] + [0] * 81 + [1, 2]


def test_graduated_words(client, db, make_card, french):
    make_card("uno").sense.word.status = "graduated"
    make_card("dos")
    db.commit()
    assert get(client)["graduated_words"] == 1


def test_accuracy(client, db, make_card, french):
    card = make_card("uno")
    other = make_card("chien", sense=french)
    first = START - timedelta(days=29)
    log(db, card, first, level_before=2)  # 30일의 첫 순간
    log(db, card, first - timedelta(seconds=1), level_before=2)  # 30일 밖
    log(db, card, START, level_before=2, used_korean=True)
    log(db, card, START + timedelta(minutes=1), level_before=2, correct=False)
    log(db, card, START + timedelta(minutes=2), level_before=7, correct=False, used_korean=True)
    log(db, card, START + timedelta(minutes=3), level_before=1)  # 1칸은 뺀다
    log(db, card, START + timedelta(minutes=4), level_before=3, undone=True)
    log(db, card, START, level_before=3, user_id=uuid4())
    log(db, other, START, level_before=3)
    empty = {"correct": 0, "korean": 0, "wrong": 0}
    assert get(client)["accuracy"] == [
        {"level": 2, "correct": 1, "korean": 1, "wrong": 1},
        *({"level": level, **empty} for level in range(3, 7)),
        {"level": 7, **empty, "wrong": 1},
    ]
