from datetime import UTC, date, datetime
from uuid import uuid4

import pytest

from app.models import Base, Media, Profile, ReviewLog
from scripts.import_backup import restore
from tests.conftest import USER


def export(client) -> dict[str, list[dict]]:
    data = client.get("/api/export").json()
    return {name: sorted(rows, key=lambda row: row["id"]) for name, rows in data.items()}


def wipe(db):
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(table.delete())
    db.commit()


@pytest.fixture
def backup(client, db, make_card):
    """모든 테이블에 한 줄씩 있는 백업."""
    image = Media(user_id=USER, kind="image", source_url="https://example.com/a.jpg")
    card = make_card("perro", status="active", due_on=date(2026, 1, 2), image=image)
    db.add(
        ReviewLog(
            user_id=USER,
            card_id=card.id,
            answered_at=datetime.now(UTC),
            correct=True,
            used_korean=False,
            level_before=1,
            level_after=2,
        )
    )
    db.commit()
    data = export(client)
    assert all(data.values())
    return data


def test_restores_everything(client, db, backup):
    wipe(db)

    assert restore(backup) == {name: 1 for name in backup}
    assert export(client) == backup


def test_refuses_over_existing_data(client, backup):
    with pytest.raises(ValueError, match="이미 기록"):
        restore(backup)
    assert export(client) == backup


def test_refuses_other_account(client, db, backup):
    wipe(db)
    backup["review_logs"][0]["user_id"] = str(uuid4())

    with pytest.raises(ValueError, match="ALLOWED_USER_ID"):
        restore(backup)
    assert not any(export(client).values())


def test_empty_profile_is_replaced(client, db, backup):
    wipe(db)
    client.get("/api/settings")
    assert db.query(Profile).count() == 1
    db.rollback()

    restore(backup)

    assert export(client) == backup
