# 01. 서버 뼈대, 로그인 확인, DB, 복습 규칙

## 기록
- Supabase 로컬 실행(필요한 서비스만), 가입 차단, 비공개 `media` 버킷. 토큰은 ES256이고 JWKS로 확인됨.
- 계정은 `backend/scripts/create_user.py`로 만든다. `ALLOWED_USER_ID`를 계정 ID로 지정한다.
- 설계서와 다른 점
  - `models/`, `schemas/` 폴더 대신 `models.py`, `schemas.py` 파일 하나씩(테이블 7개라 나눌 이유가 없음)
  - `profiles.course_id` 추가: 지금 배우는 언어를 기억할 곳이 설계서에 없었음
  - `TTS_ENABLED` 추가: Google 계정을 준비하기 전에는 음성만 꺼 둔다
  - 학습 언어는 단어 처리와 음성이 모두 되는 16개로 고정
- 확인: pytest 31개 통과(복습 규칙, 새벽 4시 경계, 토큰 거절)
