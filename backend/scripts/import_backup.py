"""내보내기(GET /api/export)로 받은 백업을 DB에 되살린다.

사용법: uv run python -m scripts.import_backup 백업파일.json
테이블이 먼저 있어야 한다(uv run alembic upgrade head).
사진·음성 파일은 백업에 없고 파일 이름만 들어 있다.
"""

import json
import sys
from datetime import date, datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy import select

from app.core.config import settings
from app.core.db import engine
from app.models import Base

# JSON에서는 문자열이 된 값만 되돌린다.
PARSE = {UUID: UUID, datetime: datetime.fromisoformat, date: date.fromisoformat}


def restore(data: dict[str, list[dict]]) -> dict[str, int]:
    user_id = settings.allowed_user_id
    rows = {}
    for table in Base.metadata.sorted_tables:
        parse = {c.name: PARSE.get(c.type.python_type) for c in table.columns}
        rows[table] = [
            {k: parse[k](v) if v is not None and parse.get(k) else v for k, v in row.items()}
            for row in data.get(table.name, [])
        ]
        # 다른 계정의 것은 넣어도 화면에 보이지 않는다.
        if any(row["user_id"] != user_id for row in rows[table]):
            raise ValueError(
                "백업의 계정이 다릅니다. ALLOWED_USER_ID를 예전 계정 ID로 맞춰 주세요."
            )

    with engine.begin() as conn:
        # 기존 기록과 섞이지 않게 한다. 프로필은 앱을 열기만 해도 생기므로 바꿔 넣는다.
        for table in rows:
            mine = select(table.c.id).where(table.c.user_id == user_id).limit(1)
            if table.name != "profiles" and conn.execute(mine).first():
                raise ValueError(f"이미 기록이 있어 되살리지 않았습니다: {table.name}")
        profiles = Base.metadata.tables["app.profiles"]
        conn.execute(profiles.delete().where(profiles.c.user_id == user_id))
        for table, values in rows.items():
            if values:
                conn.execute(table.insert(), values)
    return {table.name: len(values) for table, values in rows.items()}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("사용법: uv run python -m scripts.import_backup 백업파일.json")
    try:
        counts = restore(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
    except ValueError as error:
        sys.exit(str(error))
    for name, count in counts.items():
        print(f"{name}: {count}")
