# myff

『Fluent Forever』의 학습법을 매일 실천하는 개인용 웹앱. 무엇을 왜 만드는지는 [기획서](docs/기획서.md), 어떻게 만드는지는 [설계서](docs/설계서.md)에 있다.

## 처음 한 번

필요한 것: uv, Node.js 22.12 이상, Docker

```bash
npx supabase start
cp .env.example .env
```

`npx supabase status -o env`의 `PUBLISHABLE_KEY`와 `SECRET_KEY`를 `.env`에 옮기고, `ALLOWED_USER_ID`에는 `uuidgen | tr A-Z a-z`로 만든 값을 넣는다. 그다음 테이블과 본인 계정을 만든다.

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run python -m scripts.create_user 내이메일@example.com
cd ../frontend
npm install
```

## 실행

```bash
cd backend && uv run uvicorn app.main:app --reload
```

```bash
cd frontend && npm run dev
```

http://localhost:5173 을 연다. 비밀번호 재설정 메일은 로컬에서는 http://127.0.0.1:54324 에 도착한다.

Gemini, Pexels 키와 TTS 설정이 없으면 그 기능만 꺼진다. 카드 만들기와 복습은 그대로 쓸 수 있다.

## 확인

```bash
cd backend && uv run pytest && uv run ruff check .
```

```bash
cd frontend && npm test && npm run build && npm run e2e
```

`npm run e2e`는 Chrome으로 실행하고, 개발용 기록과 분리된 DB와 계정을 쓴다. 서버의 요청·응답 형식(`backend/app/schemas.py`)을 바꾸면 `npm run types`로 화면 타입을 다시 만든다.

## 배포

설계서 8장을 따른다. Supabase와 Google Cloud 계정이 준비된 뒤에 할 일:

1. Supabase 프로젝트에서 신규 가입을 막고, 비공개 버킷 `media`를 만들고, 로그인 주소(Site URL)를 배포 주소로 바꾼다.
2. `DATABASE_URL`을 세션 모드 주소로 두고 `uv run alembic upgrade head`, `create_user`를 실행한다. Vercel에서는 그 뒤의 DB 변경을 서버가 켜질 때 자동으로 적용한다.
3. 이미지를 빌드한다. Cloud Run은 x86_64라서 Apple Silicon에서는 `--platform`이 필요하다.

   ```bash
   docker build --platform linux/amd64 -t myff .
   ```

4. 서버 전용 값은 Secret Manager에 넣고 Cloud Run에 연결한다. `VITE_SUPABASE_PUBLISHABLE_KEY`도 환경 변수로 넣는다. 서버가 화면에 넣어 준다. 앱의 `DATABASE_URL`은 트랜잭션 모드 주소다. 메모리는 1GiB로 둔다(`--memory 1Gi`).
