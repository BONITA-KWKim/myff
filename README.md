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

Vercel이 저장소의 `Dockerfile`로 화면과 서버를 함께 빌드해 실행한다. Supabase 계정이 준비된 뒤에 할 일:

1. Supabase 프로젝트에서 신규 가입을 막고, 비공개 버킷 `media`를 만들고, 로그인 주소(Site URL)를 배포 주소로 바꾼다.
2. `DATABASE_URL`을 세션 모드 주소로 두고 `uv run alembic upgrade head`, `create_user`를 실행한다. 그 뒤의 DB 변경은 배포된 서버가 켜질 때 자동으로 적용한다.
3. Vercel에 저장소를 연결하고, `.env.example`의 값을 환경 변수로 넣는다. `VITE_SUPABASE_URL`은 넣지 않는다. `DATABASE_URL`은 트랜잭션 모드 주소다. 실행 지역은 `vercel.json`에 있다.

`main`에 합치면 자동으로 배포한다. PR마다 GitHub Actions가 서버와 화면 테스트를 돌린다(`npm run e2e`는 빠져 있어 직접 돌린다).

## 백업 되돌리기

설정 화면의 `전체 내보내기`로 받은 파일을 빈 DB에 넣는다. `ALLOWED_USER_ID`는 예전 계정과 같아야 한다. 사진과 음성 파일은 백업에 들어 있지 않다.

```bash
cd backend && uv run alembic upgrade head && uv run python -m scripts.import_backup 백업파일.json
```
