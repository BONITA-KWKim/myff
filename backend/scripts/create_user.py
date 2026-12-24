"""본인 계정을 만든다(처음 한 번). ALLOWED_USER_ID를 계정 ID로 쓴다.

사용법: uv run python -m scripts.create_user 이메일
"""

import os
import sys
from getpass import getpass

from supabase import create_client

from app.core.config import settings

email = sys.argv[1]
password = os.environ.get("NEW_USER_PASSWORD") or getpass("새 비밀번호: ")
client = create_client(settings.supabase_url, settings.supabase_secret_key)
user = client.auth.admin.create_user(
    {
        "id": str(settings.allowed_user_id),
        "email": email,
        "password": password,
        "email_confirm": True,
    }
).user
assert user.id == str(settings.allowed_user_id), f"계정 ID가 다릅니다: {user.id}"
print("계정을 만들었습니다.")
