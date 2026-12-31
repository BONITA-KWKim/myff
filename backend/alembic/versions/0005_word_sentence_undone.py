"""word sentence, undone reviews"""

from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade() -> None:
    # 배포된 앱이 새 칸을 모른 채 INSERT해도 되도록 기본값을 둔다.
    op.execute("ALTER TABLE app.words ADD COLUMN sentence varchar NOT NULL DEFAULT ''")
    op.execute("ALTER TABLE app.review_logs ADD COLUMN undone boolean NOT NULL DEFAULT false")


def downgrade() -> None:
    op.execute("ALTER TABLE app.review_logs DROP COLUMN undone")
    op.execute("ALTER TABLE app.words DROP COLUMN sentence")
