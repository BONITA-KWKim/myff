"""drop card type"""

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    # 0002부터 앱이 쓰지 않는 칸. 카드의 종류는 front_parts·back_parts로 정해진다.
    op.execute("ALTER TABLE app.cards DROP COLUMN type")


def downgrade() -> None:
    op.execute("ALTER TABLE app.cards ADD COLUMN type varchar")
