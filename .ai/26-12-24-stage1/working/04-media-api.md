# 04. 음성·이미지 API

고칠 파일: `backend/app/services/tts.py`, `backend/app/services/images.py`(새로), `backend/app/api/media.py`, `backend/tests/test_tts.py`, `backend/tests/test_media.py`

## services/tts.py
`attach_audio(db, card) -> None`: 카드의 **비어 있는** 음성만 채우고 커밋한다(어떤 글이 필요한지는 overview의 카드 약속). 이미 있는 음성은 목소리가 바뀌었어도 그대로 둔다. 꺼져 있거나(`settings.tts_enabled`) 외부 호출·저장이 실패하면 로그를 남기고 비워 둔다. 예외를 내지 않는다.
- `cache_key` = `언어|목소리|텍스트`의 sha256. 같은 키의 `Media`가 있으면 함께 쓴다.
- 이번 달 `char_count` 합 + 글자 수가 900,000을 넘으면 만들지 않는다.
- Google TTS: 목소리 이름은 `{language_code}-Chirp3-HD-{tts_voice}`, MP3, 제한 시간 10초. 클라이언트는 한 번만 만든다(가져오기만 해도 인증을 찾지 않도록 함수 안에서).
- 파일은 `audio/<uuid>.mp3`. 파일을 먼저 저장하고 DB에 적는다.

## services/images.py
- `shrink(data: bytes) -> bytes`: 설계서 6장 "직접 올린 이미지 줄이기" 표대로. JPEG·PNG·WebP·HEIC만 받고, 회전 보정 → 긴 변 640px(키우지 않음) → WebP 70. 부가 정보가 남지 않아야 한다. 열 수 없거나 너무 큰 픽셀 수면 `ValueError`. JPEG는 `draft`로 메모리를 아낀다.
- `search(query, language_code) -> list[ImageCandidate]`: Pexels 검색 12장. `src.medium` 주소와 `"<작가> / Pexels"`. Pexels가 지원하는 언어면 `locale`을 붙인다(`cmn-CN`은 `zh-CN`).

## api/media.py
- `POST /audio`: 내 카드가 아니면 404, 음성이 꺼져 있으면 503, `attach_audio` 뒤에도 비어 있으면 502
- `GET /images/search`: 키가 없으면 503, Pexels 실패는 502. `q`는 1~100자
- `POST /images`: 20MB 초과 413, `ValueError`면 415. `images/<uuid>.webp`로 저장하고 `Media`(kind=image)를 만든다
- `POST /images/pexels`: 주소와 작가만 `Media`에 저장

## 테스트
Google 클라이언트와 Pexels(httpx `MockTransport` 또는 monkeypatch)는 가짜로. 캐시 재사용, 실패해도 예외 없음, 월 한도, 회전 보정, EXIF 제거, 작은 이미지 유지, HEIC, 이미지가 아닌 파일, 20MB 초과

## 기록

- 완료(04). 고칠 파일 5개 작성, `TEST_DB=myff_test_04` 23개 통과, ruff format/check 통과. 외부 서비스는 부르지 않아 실제 TTS·Pexels 확인은 남음.
- `attach_audio`는 켜져 있으면 먼저 `db.commit()`을 한다(실패 시 rollback이 호출자의 변경을 버리지 않도록). 음성 하나마다 커밋.
- 월 사용량은 UTC 달 기준. 같은 `cache_key` 재사용은 한도와 상관없이 된다.
- 픽셀 수는 JPEG `draft` 뒤 크기가 `Image.MAX_IMAGE_PIXELS`(약 8,900만)를 넘으면 거절.
- 색 프로파일(ICC)도 지운다. P3 사진 색이 옅어 보이면 sRGB 변환 추가(`shortcut` 주석).
- Pexels `locale` 목록은 공식 API 문서로 확인. `en-GB`, `es-US`는 목록에 없어 붙이지 않는다.
