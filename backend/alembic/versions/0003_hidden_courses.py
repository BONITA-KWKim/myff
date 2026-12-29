"""hidden courses"""

from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    # 배포된 앱이 새 칸을 모른 채 INSERT해도 되도록 기본값을 둔다.
    op.execute("ALTER TABLE app.courses ADD COLUMN hidden boolean NOT NULL DEFAULT false")


def downgrade() -> None:
    op.execute("ALTER TABLE app.courses DROP COLUMN hidden")
