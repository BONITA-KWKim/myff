"""복습 규칙. DB나 외부 서비스에 의존하지 않는 순수 함수만 둔다."""

from collections import Counter
from collections.abc import Callable, Hashable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Protocol
from zoneinfo import ZoneInfo

INTERVALS = {1: 0, 2: 2, 3: 4, 4: 8, 5: 16, 6: 32, 7: 64}
LAST_LEVEL = 7
MAX_LAPSES = 4


class Reviewable(Protocol):
    level: int
    due_on: date | None


@dataclass(frozen=True)
class Result:
    status: str
    level: int
    due_on: date | None
    lapses: int


def study_date(now: datetime, timezone: str, day_start_hour: int) -> date:
    """하루는 사용자 시간대의 day_start_hour시에 시작한다."""
    local = now.astimezone(ZoneInfo(timezone))
    return local.date() - timedelta(days=local.hour < day_start_hour)


def day_start(day: date, timezone: str, day_start_hour: int) -> datetime:
    return datetime.combine(day, time(day_start_hour), ZoneInfo(timezone))


def answer(level: int, lapses: int, correct: bool, used_korean: bool, today: date) -> Result:
    if not correct:
        lapses += level >= 2
        if lapses >= MAX_LAPSES:
            return Result("rework", 1, None, lapses)
        return Result("active", 1, today, lapses)
    if used_korean:
        return Result("active", level, today + timedelta(days=INTERVALS[level]), lapses)
    if level == LAST_LEVEL:
        return Result("graduated", level, None, lapses)
    return Result("active", level + 1, today + timedelta(days=INTERVALS[level + 1]), lapses)


def pick_reviews[T: Reviewable](cards: Sequence[T], today: date, limit: int) -> list[T]:
    """급한 카드(밀린 일수 ÷ 간격)부터 limit장을 골라 높은 레벨부터 보여 준다."""

    def urgency(card: T) -> float:
        return (today - card.due_on).days / max(INTERVALS[card.level], 1)

    chosen = sorted(cards, key=urgency, reverse=True)[: max(limit, 0)]
    return sorted(chosen, key=lambda c: c.level, reverse=True)


def spread[T](cards: Sequence[T], word: Callable[[T], Hashable]) -> list[T]:
    """같은 단어의 두 번째 카드부터 뒤로 보낸다. 그 밖의 순서는 그대로다."""
    seen: Counter[Hashable] = Counter()

    def turn(card: T) -> int:
        seen[word(card)] += 1
        return seen[word(card)]

    return sorted(cards, key=turn)
