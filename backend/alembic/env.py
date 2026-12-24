from sqlalchemy import create_engine, pool, text

from alembic import context
from app.core.config import settings
from app.models import SCHEMA, Base

# 배포할 때는 DATABASE_URL에 세션 모드 주소를 넣고 실행한다.
engine = create_engine(settings.database_url, poolclass=pool.NullPool)

with engine.begin() as connection:
    connection.execute(text(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}"))
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema=SCHEMA,
        include_schemas=True,
        include_name=lambda name, type_, _: type_ != "schema" or name == SCHEMA,
    )
    context.run_migrations()
