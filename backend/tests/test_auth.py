from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.core import auth
from app.main import app
from tests.conftest import USER

KEY = ec.generate_private_key(ec.SECP256R1())


def token(key=KEY, **claims):
    return jwt.encode(
        {
            "sub": str(USER),
            "aud": "authenticated",
            "iss": auth.ISSUER,
            "exp": datetime.now(UTC) + timedelta(minutes=5),
            **claims,
        },
        key,
        algorithm="ES256",
    )


def status(db, bearer: str | None) -> int:
    headers = {"Authorization": f"Bearer {bearer}"} if bearer else {}
    return TestClient(app).get("/api/today", headers=headers).status_code


@pytest.fixture(autouse=True)
def signing_key(monkeypatch):
    monkeypatch.setattr(
        auth, "jwks", SimpleNamespace(get_signing_key_from_jwt=lambda _: KEY.public_key())
    )


def test_every_api_needs_login():
    client = TestClient(app)
    paths = client.get("/openapi.json").json()["paths"]
    assert paths
    for path, methods in paths.items():
        for method in methods:
            assert client.request(method, path).status_code == 401, (method, path)


def test_own_account_passes(db):
    # 로그인은 통과하고, 학습 언어를 고르지 않았다는 답을 받는다.
    assert status(db, token()) == 409


def test_token_made_a_moment_ahead_of_our_clock_passes(db):
    assert status(db, token(iat=datetime.now(UTC) + timedelta(seconds=3))) == 409


def test_other_account_is_rejected(db):
    assert status(db, token(sub=str(uuid4()))) == 403


@pytest.mark.parametrize(
    "bad",
    [
        "not-a-token",
        token(key=ec.generate_private_key(ec.SECP256R1())),
        token(exp=datetime.now(UTC) - timedelta(minutes=1)),
        token(aud="anon"),
        token(iss="https://evil.example/auth/v1"),
    ],
    ids=["garbage", "wrong-key", "expired", "wrong-audience", "wrong-issuer"],
)
def test_invalid_token_is_rejected(db, bad):
    assert status(db, bad) == 401


def test_key_server_down_is_not_a_logout(db, monkeypatch):
    def down(_):
        raise jwt.PyJWKClientConnectionError("down")

    monkeypatch.setattr(auth, "jwks", SimpleNamespace(get_signing_key_from_jwt=down))
    assert status(db, token()) == 503
