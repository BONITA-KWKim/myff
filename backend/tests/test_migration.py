from uuid import uuid4

import psycopg
from alembic.config import Config

from alembic import command
from app.core.config import ROOT, settings
from tests.conftest import DB_NAME, SERVER, USER

NAME = f"{DB_NAME}_migration"


def test_card_sides(monkeypatch):
    with psycopg.connect(f"{SERVER}/postgres", autocommit=True) as conn:
        conn.execute(f'DROP DATABASE IF EXISTS "{NAME}" WITH (FORCE)')
        conn.execute(f'CREATE DATABASE "{NAME}"')
    # alembic/env.py가 이 값으로 접속한다.
    monkeypatch.setattr(settings, "database_url", f"{SERVER}/{NAME}")
    config = Config(ROOT / "backend" / "alembic.ini")
    command.upgrade(config, "0001")

    course, word, sense, image = (uuid4() for _ in range(4))
    old_card = """
        INSERT INTO app.cards (id, user_id, sense_id, type, front, back, personal_note,
                               image_media_id, status, level, lapses)
        VALUES (%s, %s, %s, %s, %s, %s, '', %s, 'new', 1, 0)
    """

    def insert(conn, kind, front, back, image_id=None):
        card = uuid4()
        conn.execute(old_card, [card, USER, sense, kind, front, back, image_id])
        return card

    with psycopg.connect(f"{SERVER}/{NAME}", autocommit=True) as conn:
        conn.execute(
            "INSERT INTO app.courses (id, user_id, language_code, tts_voice)"
            " VALUES (%s, %s, 'es-ES', 'Kore')",
            [course, USER],
        )
        conn.execute(
            "INSERT INTO app.words (id, user_id, course_id, lemma, status, source)"
            " VALUES (%s, %s, %s, 'perro', 'learning', 'manual')",
            [word, USER, course],
        )
        conn.execute(
            "INSERT INTO app.senses (id, user_id, word_id, part_of_speech, definition_target,"
            " meaning_ko) VALUES (%s, %s, %s, '', 'animal', '개')",
            [sense, USER, word],
        )
        conn.execute(
            "INSERT INTO app.media (id, user_id, kind, char_count) VALUES (%s, %s, 'image', 0)",
            [image, USER],
        )
        cards = [
            insert(conn, "picture", "", "el perro", image),
            insert(conn, "picture", "", "perro"),
            insert(conn, "listening", "", "perro"),
            insert(conn, "cloze", "El ____ ladra.", "El perro ladra."),
        ]

        command.upgrade(config, "0002")

        def row(card):
            return conn.execute(
                "SELECT front_parts, back_parts, front, back, sentence, cloze_other"
                " FROM app.cards WHERE id = %s",
                [card],
            ).fetchone()

        picture_back = ["word", "audio", "definition", "note"]
        assert [row(card) for card in cards] == [
            (["image"], picture_back, "", "el perro", "", ""),
            (["definition"], ["word", "audio", "note"], "", "perro", "", ""),
            (["audio"], ["image", "word", "definition", "note"], "", "perro", "", ""),
            (
                ["image", "cloze"],
                ["word", "audio", "definition", "sentence", "note"],
                "El ____ ladra.",
                "perro",
                "El perro ladra.",
                "",
            ),
        ]
        # 배포된 앱은 새 칸 없이 넣는다.
        added = insert(conn, "listening", "", "perro")
        assert row(added) == (["image"], picture_back, "", "perro", "", "")

        # 0004가 지운 type은 내용으로 다시 채운다.
        command.upgrade(config, "head")
        command.downgrade(config, "0001")
        backs = conn.execute("SELECT back FROM app.cards WHERE type = 'cloze'").fetchall()
        assert backs == [("El perro ladra.",)]

    with psycopg.connect(f"{SERVER}/postgres", autocommit=True) as conn:
        conn.execute(f'DROP DATABASE "{NAME}" WITH (FORCE)')
