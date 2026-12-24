# 03. 오늘의 학습·답 기록 API

고칠 파일: `backend/app/api/today.py`, `backend/app/api/reviews.py`, `backend/tests/test_today.py`, `backend/tests/test_reviews.py`

## GET /today
오늘 = `today_for(profile)`. 지금 배우는 언어(`course`)의 카드만 본다.
- 복습할 카드: `status=active`이고 `due_on <= 오늘`
- `answered_today`: `day_start(오늘)` 이후 기록이 있는 카드. 그중 그 전 기록이 없는 카드는 `started_today`(오늘 처음 연 새 카드)
- 오늘 이미 답한 카드가 다시 나온 것(틀린 카드)은 상한과 상관없이 항상 넣는다. 나머지는 `pick_reviews`로 `daily_review_limit - (answered_today 중 started_today가 아닌 수)`장까지. 합친 뒤 높은 레벨부터, 레벨 1은 마지막
- `overdue_count`: `due_on < 오늘`인 복습 카드 전체 수(상한에 걸려 빠진 것 포함)
- `new_cards`: `overdue_count`가 0일 때만 `status=new`를 오래된 순으로 `daily_new_limit - started_today`장
- `rework_count`: `status=rework` 카드 수

## POST /reviews
트랜잭션 하나로: 카드 행 잠금(`with_for_update`, 내 카드가 아니면 404) → 같은 `id`의 기록이 있으면 계산 없이 지금 상태를 답함 → `srs.answer` → 카드 수정과 `ReviewLog` 추가 → 커밋.
- 이미 끝난 카드(졸업, `rework`, `active`인데 `due_on > 오늘`)에 온 답은 기록하지 않고 지금 상태를 답한다. 다른 기기에 남아 있던 옛 화면에서 온 답이다.
- 졸업했고 그 단어의 모든 카드가 졸업이면 `Word.status = "graduated"`

## 테스트
상한 초과, 밀린 카드가 있을 때 새 카드 중지, 하루 새 카드 수, 틀린 카드가 다시 나옴, 같은 `id` 두 번, **같은 `id` 동시 요청(스레드 2개)에 기록 하나**, 남의 카드 404, 다른 기기의 옛 답, 단어 졸업

## 기록

- 상태: 구현 완료. `GET /today`, `POST /reviews`, 테스트 15개 통과(`TEST_DB=myff_test_03`), ruff 통과.
- 결정: 카드 행 잠금 뒤에 같은 `id`를 확인한다. 단어 졸업 확인 때 단어 행도 잠근다(같은 단어의 두 카드가 동시에 졸업하는 경우).
- 결정: 밀린 카드는 메모리에서 고른다(사용자 한 명이라 충분). `today`는 테스트에서 2026-01-10으로 고정한다.
- 확인: 카드 잠금을 빼면 동시 요청 테스트가 `IntegrityError`로 실패한다(되돌려 놓음).
- 남은 일: 없음.
