# 05. 카드 API, AI 초안

고칠 파일: `backend/app/services/ai.py`(새로), `backend/app/api/cards.py`, `backend/tests/test_ai.py`, `backend/tests/test_cards.py`

## services/ai.py
`draft_senses(word, language_code) -> CardDraft`, 실패하면 `AiError`.
- `google-genai`의 `generate_content`에 `response_mime_type="application/json"`, `response_json_schema=CardDraft.model_json_schema()`, 제한 시간 30초(`http_options`). 모델은 `settings.gemini_model`
- 받은 글을 `CardDraft`로 다시 검증하고, 틀리면 **한 번만** 다시 요청한다. 네트워크·API 오류는 `AiError`
- 요청 내용: 흔한 뜻부터 최대 3개, 배우는 언어로 된 쉬운 설명(그 단어를 쓰지 않고), 짧은 한국어 뜻, 일상 예문과 단어 자리를 `____`로 바꾼 빈칸 문장, 배우는 언어로 된 구체적인 이미지 검색어
- 사용한 토큰 수(`usage_metadata`)를 로그로 남긴다
- Gemini를 부르는 코드는 이 파일에만 둔다

## api/cards.py
- `POST /cards/draft`: 키가 없으면 503, `AiError`는 502
- `POST /cards`: `words.get_or_create`로 단어를 찾거나 만들고 `status="learning"`. 뜻(`Sense`) 하나와 `types`마다 카드 한 장(중복 종류는 한 번). `image_media_id`는 내 이미지여야 한다(아니면 404). 커밋한 뒤 카드마다 `tts.attach_audio(db, card)`
- `GET /cards`: 지금 언어의 카드, `word_id`·`status`로 거르기, 만든 순서
- `GET /cards/{id}`, `PATCH /cards/{id}`: 내 카드만
- `PATCH`: 보낸 항목만 고친다(`exclude_unset`). 설명·한국어 뜻은 `Sense`에. 빈칸 카드의 앞면을 비우면 422
  - `back`이 바뀌면 cloze는 `sentence_audio_id`, 나머지는 `word_audio_id`를 비우고, 커밋 뒤 `attach_audio`로 다시 채운다
  - 바뀌기 전 음성·이미지는 커밋 뒤 `remove_if_unused`
  - `status=rework`인 카드는 고치면 `active`, 레벨 1, `due_on=오늘`, `lapses=0`으로 돌아온다

`services/tts.py`는 04 작업이 채우는 중이다. 테스트에서는 `tts.attach_audio`를 가짜로 바꾼다.

## 기록

- 상태: 구현 끝. `TEST_DB=myff_test_05` 16개 통과, ruff format/check 통과
- 확인(google-genai 3.12.0): `HttpOptions.timeout`은 ms. `retry_options`가 없으면 SDK는 재시도하지 않는다. 동기 클라이언트가 `httpx2`라 네트워크 예외가 그대로 올라와서 `Exception`으로 잡아 `AiError`로 바꾼다
- 결정: 생각 토큰도 로그에 남긴다. PATCH의 null은 `image_media_id`만 반영. rework 복귀는 고친 항목이 있을 때만. 같은 요청에서 만든 카드는 `created_at`이 같아 id로 순서를 고정한다(types 순서는 아님)
- 남은 일: 실제 Gemini 호출 확인(모델 이름 `gemini-helium`, 스키마 수용 여부)
