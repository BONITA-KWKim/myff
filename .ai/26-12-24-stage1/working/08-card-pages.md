# 08. 카드 만들기·고치기 화면

고칠 파일: `frontend/src/pages/CardNew.tsx`, `frontend/src/pages/CardEdit.tsx`, `frontend/src/components/ImagePicker.tsx`(새로)

## ImagePicker
`{ value: {id, url} | null, onChange, query }`. 이미지 검색(`GET /images/search?q=`) 결과를 누르면 `POST /images/pexels`, 파일을 고르면 `POST /images`(FormData의 `file`). 둘 다 `{id, url}`을 받아 **저장될 모습 그대로 미리 보여 준다.** `Google 이미지에서 찾기` 링크(새 탭), 이미지 빼기. 파일은 JPEG·PNG·WebP·HEIC, 20MB까지라고 적는다. 검색이 꺼져 있어도(503) 직접 올리기는 되어야 한다. 바깥 폼을 제출하지 않도록 버튼은 `type="button"`

## CardNew (`/cards/new?word=`)
- 단어 → `AI 초안 받기`(`POST /cards/draft`) → 뜻이 여러 개면 고르기 → 칸이 채워짐. 초안이 안 되면 이유를 보여 주고 직접 쓸 수 있다
- 칸: 품사, 배우는 언어로 된 설명, 한국어 뜻, 이미지(검색어 기본값은 초안의 `image_query`, 없으면 단어), 내 기억 한 줄, 카드 종류(그림·듣기 기본 선택, 빈칸 문장 선택). 빈칸을 고르면 빈칸 문장(`____`)과 완성 문장 칸
- 저장(`POST /cards`)하면 만든 장수를 알리고 다음 단어를 바로 쓸 수 있게 비운다. `["today"]`, `["words"]`를 무효화

## CardEdit (`/cards/:id`)
- `GET /cards/{id}`. 앞면(빈칸 카드만), 정답, 설명, 한국어 뜻, 이미지, 내 기억. 설명과 한국어 뜻은 같은 뜻의 다른 카드에도 적용된다고 적는다
- `status=rework`면 여러 번 틀려서 쉬는 카드이고, 고쳐 저장하면 레벨 1부터 다시 시작한다고 알려 준다
- 음성 듣기(`AudioButton`), 비어 있으면 `음성 만들기`(`POST /audio`)
- 저장(`PATCH`)은 바뀐 칸만 보낸다. 이미지를 빼면 `image_media_id: null`. 끝나면 이전 화면으로. `["today"]`, `["cards"]` 무효화

## 기록

- 완료: `CardNew.tsx`, `CardEdit.tsx`, `components/ImagePicker.tsx`
- 결정: 저장 뒤에는 입력칸을 `key`로 통째로 비움. 직접 쓸 수 있게 칸은 처음부터 보임. 단어·검색어 칸의 Enter는 초안·검색. 이미지 저장 중에는 카드 저장을 막음(`IMAGE_SAVE_KEY`). 고치기 조회는 `gcTime: 0`
- 확인: `npx tsc --noEmit` 통과. 빌드·Playwright·브라우저 확인(390px 포함)은 안 함
- 남은 일(공통 코드, 고치지 않음): `CardUpdate.back`이 100자 제한이라 긴 빈칸 완성 문장은 고칠 수 없음 / `CardCreate`·`CardUpdate`는 빈칸의 `____`를 서버에서 확인하지 않음(화면에서만 확인) / 422 문구에 `Value error, `가 붙어 보임
