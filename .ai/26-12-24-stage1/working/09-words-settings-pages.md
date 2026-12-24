# 09. 단어장·설정 화면

고칠 파일: `frontend/src/pages/Words.tsx`, `frontend/src/pages/Settings.tsx`

## Words
- 상태 고르기(후보·학습 중·졸업), 검색, 목록(단어, 빈도 순위), `더 보기`(100개씩, `useInfiniteQuery`)
- 후보 단어에는 `카드 만들기`(`/cards/new?word=`). 학습 중·졸업 단어는 누르면 `GET /cards?word_id=`로 카드 목록(종류, 레벨, 다음 복습일, `/cards/{id}` 링크)
- 추가: 단어 하나(`POST /words`), 글 붙여넣기(`POST /words/import` text), 많이 쓰는 단어 상위 500·1,000·2,000개(top_n). 결과로 "새 단어 N개를 넣었습니다"
- 단어 빈도 자료 출처를 작게: wordfreq, CC BY-SA 4.0

## Settings
- 학습 언어(16개, 한국어 이름), 목소리(8개), 하루 새 카드(0~100), 하루 복습 상한(1~1000), 저장. 목소리를 바꾸면 새 카드부터 적용된다고 적는다
- 언어 목록은 `Record<NonNullable<Schemas["SettingsOut"]["language_code"]>, string>`으로 만들어 서버와 어긋나면 빌드가 실패하게 한다
- 처음(`language_code`가 null)이면 학습 언어를 고르라고 안내하고, 저장하면 다음에 할 일(단어장에서 기본 단어 불러오기)을 링크로 알려 준다
- 저장 뒤 `["settings"]`를 고치고 나머지 쿼리는 무효화
- `전체 내보내기`: `GET /export`를 받아 `myff-YYYY-MM-DD.json`으로 저장. 무료 요금제에는 자동 백업이 없으니 주 1회 권한다고 적는다
- `로그아웃`: `supabase.auth.signOut()` 뒤 react-query 캐시를 비운다

## 기록

- 완료: `Words.tsx`, `Settings.tsx` 작성.
- 결정: 검색은 `찾기`를 눌러야 요청. 단어 넣기는 접힌 `단어 넣기` 영역. 단어 하나 추가 결과는 응답에 개수가 없어 "‘x’ 단어를 넣었습니다"로 표시. "다음에 할 일" 링크는 학습 언어가 바뀐 저장 뒤에만 표시.
- 확인: `npx tsc --noEmit` 통과. 빌드·Playwright·실제 서버 연결·390px 화면 눈 확인은 안 함.
- 남은 일: 본 세션에서 화면 확인. 입력 검증 오류(422)는 서버 메시지가 영어로 보일 수 있음.
