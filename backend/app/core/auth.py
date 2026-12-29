from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

ISSUER = f"{settings.supabase_url}/auth/v1"
jwks = jwt.PyJWKClient(f"{ISSUER}/.well-known/jwks.json")
bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> UUID:
    if credentials is None:
        raise HTTPException(401, "로그인이 필요합니다.")
    try:
        key = jwks.get_signing_key_from_jwt(credentials.credentials)
        claims = jwt.decode(
            credentials.credentials,
            key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=ISSUER,
            leeway=10,  # 서버 시계가 조금 늦어도 방금 만든 토큰을 거절하지 않는다.
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWKClientConnectionError as e:
        # 401로 답하면 화면이 로그아웃시키므로, 확인 서버 장애는 구분한다.
        raise HTTPException(503, "로그인 확인 서버에 연결할 수 없습니다.") from e
    except jwt.PyJWTError as e:
        raise HTTPException(401, "로그인이 만료되었거나 올바르지 않습니다.") from e
    if claims["sub"] != str(settings.allowed_user_id):
        raise HTTPException(403, "이 앱을 사용할 수 없는 계정입니다.")
    return settings.allowed_user_id


UserId = Annotated[UUID, Depends(current_user)]
