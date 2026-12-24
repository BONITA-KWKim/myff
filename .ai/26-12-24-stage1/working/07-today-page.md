# 07. 오늘의 학습 화면

고칠 파일: `frontend/src/pages/Today.tsx`, `frontend/src/components/ReviewCard.tsx`(새로), `frontend/src/study.ts`(새로), `frontend/src/study.test.ts`(새로)

- 첫 화면: 복습 카드 수와 새 카드 수, `학습 시작`. 밀린 카드가 있어 새 카드를 멈췄으면(`overdue_count > 0`) 그 이유를 한 줄로. 둘 다 0이면 끝 화면
- 학습: 복습 → 새 카드 순서. 앞면(overview의 카드 약속) → `정답 보기` → 뒷면(정답, 빈칸 카드는 단어도, 음성, 설명, 내 기억 한 줄) → `틀림` / `맞음`. 남은 장수와 지금 레벨(1~7)을 보여 준다
- 듣기 카드는 앞면에서 음성을 한 번 자동 재생하고 다시 듣기 버튼을 둔다. 음성이 없으면 설명을 대신 보여 준다. 이미지에는 `image_attribution`을 작게 표시
- `한국어 보기`: 앞면·뒷면 모두. **앞면에서 눌렀을 때만** `used_korean=true`이고, 맞혀도 레벨이 오르지 않는다고 알려 준다
- 답 보내기: `id`는 버튼을 누를 때 `crypto.randomUUID()`로 **한 번** 만들고, 다시 보낼 때도 같은 `id`를 쓴다(react-query `retry`와 `다시 보내기` 버튼). 보내는 동안 버튼을 막는다
- 서버가 `active`이고 `due_on`이 오늘(`TodayOut.date`) 이하라고 답하면 새 레벨로 고쳐 줄 끝에 다시 넣는다. 이 판단은 `study.ts`의 순수 함수로 만들고 vitest로 확인한다
- 줄이 비면 `["today"]`를 다시 불러온다. 남은 카드(밀린 복습을 끝내 열린 새 카드 등)가 있으면 첫 화면, 없으면 끝 화면. 학습 도중에 `["today"]`가 저절로 새로 불려 줄이 바뀌면 안 된다
- 끝 화면: 끝났다는 말, `rework_count > 0`이면 `GET /cards?status=rework`로 "고칠 카드" 목록(`/cards/{id}` 링크), 새 카드를 만들 링크

## 기록

- 구현 완료: `study.ts`(`nextQueue`), `study.test.ts`, `components/ReviewCard.tsx`, `pages/Today.tsx`
- 결정: 학습 줄은 `Today`의 상태로 따로 둔다. 화면을 벗어나면 줄은 버리고 `["today"]`를 새로 받는다(답은 서버에 남음).
- 결정: 버튼 줄은 메뉴 바로 위(컴퓨터는 화면 아래)에 고정. 보내기 실패 때는 그 자리에 `다시 보내기`만 둬서 새 `id`가 생기지 않게 한다. 자동 재시도 2번.
- 확인: `npx tsc --noEmit` 통과, `vitest run src/study.test.ts` 3개 통과. 빌드·브라우저·실제 API 확인은 안 함.
- 남은 일: 실제 API로 390px 화면 확인. `text-right`는 Tailwind에서 색과 오른쪽 정렬을 함께 적용함(지금 버튼에서는 티가 안 남).
