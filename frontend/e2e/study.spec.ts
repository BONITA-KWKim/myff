import { expect, test } from "@playwright/test";
import { login } from "./login";

// 테스트 서버는 AI·음성·이미지 검색을 꺼 두므로, 외부 서비스 없이도 카드를 만들고 복습할 수 있는지 함께 확인한다.
test("언어를 고르고, 카드를 만들고, 복습하면 다음 복습일이 정해진다", async ({ page }, info) => {
  const word = `perro${info.project.name}`; // 휴대폰·컴퓨터 테스트가 같은 DB를 쓴다

  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("es-ES");
  await page.getByRole("button", { name: "저장" }).click();

  await page.goto(`/cards/new?word=${word}`);
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue(word);
  await page.getByLabel(/설명/).fill("Animal que ladra y vive con personas.");
  await page.getByLabel(/한국어 뜻/).fill("개");
  await page.getByLabel(/내 기억/).fill("할머니 댁 흰둥이");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText(/2장/)).toBeVisible();

  await page.getByRole("link", { name: "오늘" }).click();
  await page.getByRole("button", { name: /학습 시작/ }).click();

  // 첫 장: 한국어를 먼저 보고 맞힘 → 레벨 1 그대로라 오늘 다시 나온다.
  await expect(page.getByText("Animal que ladra")).toBeVisible();
  await expect(page.getByText("할머니 댁 흰둥이")).toBeHidden();
  await page.getByRole("button", { name: "한국어 보기" }).click();
  await expect(page.getByText("개", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "정답 보기" }).click();
  await expect(page.getByText("할머니 댁 흰둥이")).toBeVisible();
  await page.screenshot({ path: info.outputPath("back.png") });
  await page.getByRole("button", { name: "맞음" }).click();

  // 둘째 장과 다시 나온 첫 장: 바로 맞힘
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "정답 보기" }).click();
    await page.getByRole("button", { name: "맞음" }).click();
  }
  await expect(page.getByText("오늘 학습을 모두 끝냈습니다.")).toBeVisible();

  // 두 장 모두 레벨 2, 이틀 뒤
  const due = await page.evaluate(async (lemma) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
    const token = JSON.parse(localStorage.getItem(key)!).access_token;
    const get = (path: string) =>
      fetch(`/api${path}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
    const [{ id }] = await get(`/words?q=${lemma}`);
    const { date } = await get("/today");
    const cards: { level: number; due_on: string }[] = await get(`/cards?word_id=${id}`);
    return cards.map((c) => [c.level, (Date.parse(c.due_on) - Date.parse(date)) / 86_400_000]);
  }, word);
  expect(due).toEqual([
    [2, 2],
    [2, 2],
  ]);
});
