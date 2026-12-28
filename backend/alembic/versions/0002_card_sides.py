"""card sides"""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    # 배포된 앱이 새 칸을 모른 채 INSERT해도 되도록 기본값을 둔다.
    op.execute("""
        ALTER TABLE app.cards
            ADD COLUMN front_parts varchar[] NOT NULL DEFAULT '{image}',
            ADD COLUMN back_parts varchar[] NOT NULL DEFAULT '{word,audio,definition,note}',
            ADD COLUMN cloze_other varchar NOT NULL DEFAULT '',
            ADD COLUMN sentence varchar NOT NULL DEFAULT ''
    """)
    # type은 다음 DB 변경 때 지운다.
    op.execute("ALTER TABLE app.cards ALTER COLUMN type DROP NOT NULL")
    # 그림 카드 가운데 이미지가 있는 것은 기본값 그대로다.
    op.execute("""
        UPDATE app.cards SET front_parts = '{definition}', back_parts = '{word,audio,note}'
        WHERE type = 'picture' AND image_media_id IS NULL
    """)
    op.execute("""
        UPDATE app.cards SET front_parts = '{audio}', back_parts = '{image,word,definition,note}'
        WHERE type = 'listening'
    """)
    # 빈칸 카드의 back은 완성 문장이었다. 그 칸에는 이제 단어가 들어간다.
    op.execute("""
        UPDATE app.cards AS c SET
            front_parts = '{image,cloze}',
            back_parts = '{word,audio,definition,sentence,note}',
            sentence = c.back,
            back = w.lemma
        FROM app.senses AS s JOIN app.words AS w ON w.id = s.word_id
        WHERE s.id = c.sense_id AND c.type = 'cloze'
    """)


def downgrade() -> None:
    # 옛 종류에 없는 조합은 가까운 종류로 바꾼다.
    op.execute("""
        UPDATE app.cards SET type = CASE
            WHEN 'cloze' = ANY(front_parts) AND sentence <> '' THEN 'cloze'
            WHEN 'audio' = ANY(front_parts) THEN 'listening'
            ELSE 'picture'
        END
        WHERE type IS NULL
    """)
    op.execute("UPDATE app.cards SET back = sentence WHERE type = 'cloze' AND sentence <> ''")
    op.execute("""
        ALTER TABLE app.cards
            ALTER COLUMN type SET NOT NULL,
            DROP COLUMN front_parts,
            DROP COLUMN back_parts,
            DROP COLUMN cloze_other,
            DROP COLUMN sentence
    """)
