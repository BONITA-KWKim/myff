# 00. 공통 맥락 (모든 작업이 먼저 읽는다)

- 목표: `docs/설계서.md` 10장의 **1단계**(로그인 → 카드·복습 → 음성·단어 추가). 무엇을 왜 만드는지는 `docs/기획서.md`.
- 브랜치: `feat/stage1-learning-app`. push하지 않는다.
- 원칙: **최소 수정.** 요청에 없는 기능·옵션·추상화·패키지를 넣지 않는다. 있는 도우미를 먼저 쓴다.
- 문구와 주석은 한국어. 주석은 코드로 알 수 없는 "이유"만 한 줄로.
- 지름길에는 `shortcut: <한계>, <언제 바꿀지>` 주석을 단다.

## 작업 목록

| # | 작업 | 담당 | 먼저 끝나야 할 것 |
|---|---|---|---|
| 01 | 서버 뼈대, 로그인 확인, DB, 복습 규칙 | 본 세션 | - |
| 02 | 화면 뼈대, 로그인 화면 | 본 세션 | 01 |
| 03 | 오늘의 학습·답 기록 API | Sonnet | 01 |
| 04 | 음성·이미지 API | Sonnet | 01 |
| 05 | 카드 API, AI 초안 | Sonnet | 01 |
| 06 | 단어장·설정·내보내기 API | Sonnet | 01 |
| 07 | 오늘의 학습 화면 | Sonnet | 02 |
| 08 | 카드 만들기·고치기 화면 | Sonnet | 02 |
| 09 | 단어장·설정 화면 | Sonnet | 02 |
| 10 | 배포 이미지, 홈 화면 추가, 핵심 흐름 테스트, README | 본 세션 | 03~09 |
| 11 | ponytail-review와 수정 | 본 세션 | 10 |

03~09는 동시에 진행한다. **자기 작업 문서의 "고칠 파일" 밖은 고치지 않는다.** 밖을 고쳐야 하면 고치지 말고 보고한다.

## 함께 쓰는 코드 (이미 있음, 고치지 않음)

**서버 `backend/app`**
- `schemas.py`: 요청·응답 형식. **화면과의 약속이므로 바꾸지 않는다.**
- `models.py`: 테이블. 관계는 `lazy="selectin"`이라 `with_for_update()`를 그대로 쓸 수 있다.
- `core/auth.py`의 `UserId`, `core/db.py`의 `Db`, `core/profile.py`의 `CurrentProfile`·`CurrentCourse`·`today_for(profile)`
- `services/srs.py`: `answer`, `pick_reviews`, `study_date`, `day_start` (순수 함수)
- `services/cards.py`: `cards_out(cards) -> list[CardOut]`, `remove_if_unused(db, media_id)`
- `services/words.py`: `get_or_create`, `lemmas_from_text`, `top_lemmas`, `freq_rank`
- `services/storage.py`: `save`, `remove`, `signed_urls`. 테스트에서 가짜로 바뀌므로 **`storage.save(...)`처럼 모듈째 부른다.**
- 로그인 확인은 `main.py`에서 모든 `/api`에 걸려 있다.
- 다른 사람 자료를 건드리지 않도록 조회에는 항상 `user_id`나 `course_id` 조건을 넣는다. 없으면 404.

**화면 `frontend/src`**
- `api/client.ts`: `api<T>(path, {method, body})`, `Schemas["CardOut"]` 같은 타입. 오류는 `error.message`를 그대로 보여 준다.
- `components/AudioButton.tsx`: `<AudioButton url label />`, `play(url, rate?)`
- 스타일은 Tailwind와 `index.css`의 `btn`, `btn-primary`, `field`, `sheet`, 색 `ink·muted·line·accent·correct·wrong`만 쓴다. 어두운 화면은 색 변수가 알아서 바뀐다.
- 화면 틀(`App.tsx`)이 여백과 메뉴를 준다. 페이지는 `<h1 className="text-2xl font-bold">`부터 시작한다.
- react-query 키: `["settings"]`, `["today"]`, `["words", …]`, `["cards", …]`
- 휴대폰(폭 390px)이 먼저다. 누르는 곳은 높이 44px 이상(`btn`이 이미 그렇다). 입력칸에는 `label`을 붙인다.

## 카드 약속

| 종류 | `front` | `back` | 앞면에 보이는 것 |
|---|---|---|---|
| picture | "" | 단어 | 이미지(없으면 설명) |
| listening | "" | 단어 | 단어 음성(없으면 설명) |
| cloze | 빈칸 문장(`____`) | 완성 문장 | 빈칸 문장, 이미지 |

- 음성: `word_audio`는 picture·listening이면 `back`, cloze면 단어. `sentence_audio`는 cloze의 `back`만.
- 새 카드는 `status=new, level=1, due_on=None`이고, 첫 답부터 레벨 1 규칙을 그대로 적용한다.
- 단어 변화·어순 카드는 문법과 함께 2단계에서 만든다.

## 테스트

- 서버: `cd backend && TEST_DB=myff_test_<작업번호> uv run pytest tests/test_xxx.py -q`. **작업마다 DB 이름을 다르게** 준다. 준비물은 `tests/conftest.py`(`client`, `db`, `course`, `make_card`, `files`).
- 마치기 전: `uv run ruff format <내 파일>`, `uv run ruff check <내 파일>`
- 화면: `cd frontend && npx tsc --noEmit`(남의 파일 오류는 무시). `npm run build`와 Playwright는 본 세션이 돌린다.
- 외부 서비스(Gemini, TTS, Pexels)는 실제로 부르지 않는다.

## 기록 방법

각 작업 문서 맨 아래 `## 기록`에 결정한 것, 확인 결과, 남은 일을 짧게 적는다. 중단되면 이 기록만 보고 이어갈 수 있어야 한다.
