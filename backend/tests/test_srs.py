from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import pytest

from app.services.srs import INTERVALS, answer, day_start, pick_reviews, spread, study_date

TODAY = date(2026, 12, 24)


@dataclass
class Card:
    level: int
    due_on: date


@pytest.mark.parametrize("level", range(1, 7))
def test_correct_moves_up_one_level(level):
    r = answer(level, 0, correct=True, used_korean=False, today=TODAY)
    assert (r.status, r.level) == ("active", level + 1)
    assert r.due_on == TODAY + timedelta(days=INTERVALS[level + 1])


def test_correct_at_last_level_graduates():
    r = answer(7, 2, correct=True, used_korean=False, today=TODAY)
    assert (r.status, r.level, r.due_on, r.lapses) == ("graduated", 7, None, 2)


@pytest.mark.parametrize("level", range(1, 8))
def test_korean_first_keeps_level(level):
    r = answer(level, 0, correct=True, used_korean=True, today=TODAY)
    assert (r.status, r.level) == ("active", level)
    assert r.due_on == TODAY + timedelta(days=INTERVALS[level])


@pytest.mark.parametrize(("level", "lapses_after"), [(1, 0), (2, 1), (7, 1)])
def test_wrong_goes_back_to_level_one_today(level, lapses_after):
    r = answer(level, 0, correct=False, used_korean=False, today=TODAY)
    assert (r.status, r.level, r.due_on, r.lapses) == ("active", 1, TODAY, lapses_after)


def test_fourth_lapse_needs_rework():
    assert answer(2, 2, correct=False, used_korean=False, today=TODAY).status == "active"
    r = answer(2, 3, correct=False, used_korean=False, today=TODAY)
    assert (r.status, r.due_on, r.lapses) == ("rework", None, 4)


def test_level_one_miss_is_not_a_lapse_even_at_three():
    assert answer(1, 3, correct=False, used_korean=False, today=TODAY).status == "active"


def test_never_wrong_graduates_in_126_days():
    level, day, status = 1, TODAY, "active"
    while status == "active":
        r = answer(level, 0, correct=True, used_korean=False, today=day)
        level, day, status = r.level, r.due_on or day, r.status
    assert (day - TODAY).days == 126


def test_day_starts_at_four_in_user_timezone():
    # 서울 새벽 3:59 = UTC 전날 18:59
    before = datetime(2026, 12, 23, 18, 59, tzinfo=UTC)
    assert study_date(before, "Asia/Seoul", 4) == date(2026, 12, 23)
    assert study_date(before + timedelta(minutes=1), "Asia/Seoul", 4) == TODAY
    assert day_start(TODAY, "Asia/Seoul", 4) == datetime(2026, 12, 23, 19, 0, tzinfo=UTC)


def test_pick_prefers_urgent_cards_and_shows_high_levels_first():
    slow = Card(7, TODAY - timedelta(days=8))  # 8/64
    fast = Card(2, TODAY - timedelta(days=2))  # 2/2
    first = Card(1, TODAY)
    assert pick_reviews([first, slow, fast], TODAY, 2) == [slow, fast]
    assert pick_reviews([first, slow, fast], TODAY, 100) == [slow, fast, first]
    assert pick_reviews([slow], TODAY, -1) == []


def test_spread_moves_repeated_words_back():
    cards = ["a1", "a2", "b1", "a3", "c1", "b2"]
    assert spread(cards, lambda c: c[0]) == ["a1", "b1", "c1", "a2", "b2", "a3"]
