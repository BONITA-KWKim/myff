# 1단계: 화면 빌드
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2단계: 서버와 빌드된 화면
FROM python:3.15-slim
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 PATH=/app/backend/.venv/bin:$PATH
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY backend/ ./
COPY --from=web /web/dist /app/frontend/dist
USER nobody
# DB 변경은 Vercel의 실제 배포에서만 적용한다. 미리 보기(PR)가 실제 DB를 바꾸면 안 된다.
# 실패해도 서버는 켠다. 이전 버전으로 되돌리면 alembic이 더 새로운 DB 버전을 몰라 실패하기 때문이다.
CMD ["sh", "-c", "[ \"$VERCEL_ENV\" = production ] && alembic upgrade head && echo 'DB 변경 확인 완료'; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
