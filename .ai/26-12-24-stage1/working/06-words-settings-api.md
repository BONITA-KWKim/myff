# 06. 단어장·설정·내보내기 API

고칠 파일: `backend/app/api/words.py`, `backend/app/api/settings.py`, `backend/tests/test_words.py`, `backend/tests/test_settings.py`

## words
- `GET /words`: 지금 언어의 단어. `status`, `q`(포함 검색, 특수문자 이스케이프)로 거르고 빈도 순위가 높은 순(없으면 뒤로), 같으면 단어순. `offset`·`limit`
- `POST /words`: `words.get_or_create`. 이미 있으면 그대로 답한다
- `POST /words/import`: `text`가 있으면 `lemmas_from_text`(source=text), `top_n`이 있으면 `top_lemmas`(source=frequency). 둘 다 없으면 422. 한 번에 넣고(`on conflict do nothing`) 새로 들어간 수를 답한다. `freq_rank`도 채운다

## settings
- `GET /settings`: 언어를 고르지 않았으면 `language_code=None`, 목소리는 "Kore"
- `PATCH /settings`: 언어를 바꾸면 그 언어의 `Course`를 찾거나 만들어 `profile.course`로. 목소리는 (바뀐 뒤의) 지금 언어에 저장하고, 언어가 없는데 목소리만 오면 409. 이전 언어의 단어와 카드는 그대로 남는다
- `GET /export`: `Base.metadata.sorted_tables`를 돌며 내 줄 전부를 `{테이블 이름: [줄, …]}`로

## 기록

- 완료: `GET/POST /words`, `POST /words/import`, `GET/PATCH /settings`, `GET /export` 구현.
- 결정: 가져오기는 `insert … on conflict do nothing returning id`(SQLAlchemy가 1000줄씩 나눠 보내 매개변수 한도 문제 없음). `text`와 `top_n`이 둘 다 오면 `text`만 쓴다.
- 확인: test_words·test_settings 11개 통과, ruff format/check 통과. 언어를 바꿨다 돌아와도 단어·목소리 유지, 내보내기에 다른 사용자 줄 없음.
- 남은 일: 없음.
