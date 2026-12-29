from sqlalchemy import create_engine, pool, text

from alembic import context
from app.core.config import settings
from app.models import SCHEMA, Base

# 배포된 서버는 켜질 때 앱과 같은 트랜잭션 모드 주소로 실행한다(app/core/db.py 참고).
engine = create_engine(
    settings.database_url, poolclass=pool.NullPool, connect_args={"prepare_threshold": None}
)

with engine.begin() as connection:
    # 서버 여러 대가 동시에 켜져도 한 대씩 적용한다.
    connection.execute(text("SELECT pg_advisory_xact_lock(1)"))
    connection.execute(text(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}"))
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema=SCHEMA,
        include_schemas=True,
        include_name=lambda name, type_, _: type_ != "schema" or name == SCHEMA,
    )
    context.run_migrations()
