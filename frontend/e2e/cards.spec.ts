import { expect, type Page, test } from "@playwright/test";
import { login } from "./login";

// 다른 테스트가 세는 스페인어 카드에 섞이지 않게 이탈리아어를 쓴다.
async function loginItalian(page: Page) {
  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("it-IT");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();
}

test("응답이 끊긴 저장을 다시 해도 카드는 한 장이고, 카드와 단어를 뺄 수 있다", async ({ page }, info) => {
  const word = `gatto${info.project.name}`;
  page.on("dialog", (dialog) => dialog.accept());
  await loginItalian(page);

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  const input = page.getByLabel("단어 하나");
  await expect(page.getByRole("heading", { level: 1, name: /비어 있어요|가운데/ })).toBeVisible();
  if (!(await input.isVisible())) await page.getByText("단어 넣기", { exact: true }).click();
  await input.fill(word);
  await page.getByRole("button", { name: "넣기", exact: true }).click();
  const candidate = page.getByRole("link", { name: `${word} 카드 만들기` });
  await candidate.click();

  await page.getByRole("button", { name: /^이미지 → 단어/ }).click();
  await page.getByRole("button", { name: "뜻 (원문)" }).click();
  await page.getByLabel("뜻 (원문)").fill("Animale che miagola.");
  // 서버는 저장했지만 응답은 오지 않는다.
  await page.route(
    "**/api/cards",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText(/서버에 연결하지 못했습니다/)).toBeVisible();
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("카드 1장을 만들었습니다.")).toBeVisible();

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  await page.getByRole("button", { name: `${word} 카드 보기` }).click();
  const cards = page.getByRole("dialog").getByRole("listitem");
  await expect(cards).toHaveCount(1);
  await cards.getByRole("link").click();
  await page.getByRole("button", { name: "카드 빼기" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("edit.png") });
  await page.getByRole("button", { name: "카드 빼기" }).click();

  // 카드가 없어진 단어는 다시 후보가 되고, 단어장에서 뺄 수 있다.
  await candidate.click();
  await page.screenshot({ path: info.outputPath("remove-word.png"), fullPage: true });
  await page.getByRole("button", { name: "단어장에서 빼기" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "단어장이 비어 있어요" })).toBeVisible();
  await expect(candidate).toHaveCount(0);
});

test("이미지 주소를 못 받은 채로 카드를 고쳐도 이미지는 지워지지 않는다", async ({ page }, info) => {
  await loginItalian(page);
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
    return JSON.parse(localStorage.getItem(key)!).access_token as string;
  });
  const headers = { Authorization: `Bearer ${token}` };
  const post = async (path: string, data: object) =>
    (await page.request.post(`/api${path}`, { headers, data })).json();
  const image = await post("/images/pexels", {
    source_url: "https://images.pexels.com/e2e.jpg",
    attribution: "e2e",
  });
  const [{ id }] = await post("/cards", {
    word: `cane${info.project.name}`,
    image_media_id: image.id,
    cards: [{ front: ["image"], back: ["word"] }],
  });

  await page.route(`**/api/cards/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), image_url: null } });
  });
  await page.goto(`/cards/${id}`);
  await expect(page.getByText(/이미지를 지금 불러올 수 없습니다/)).toBeVisible();
  // 카드에 놓지 않은 내용은 접힌 칸에서 쓴다.
  await page.getByText("카드에 안 보이는 내용").click();
  await page.getByLabel("내 기억").fill("메모");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("heading", { name: "카드 고치기" })).toBeHidden();

  const card = await (await page.request.get(`/api/cards/${id}`, { headers })).json();
  expect([card.personal_note, card.image_media_id]).toEqual(["메모", image.id]);

  await page.request.delete(`/api/cards/${id}`, { headers });
  const [{ id: wordId }] = await (await page.request.get("/api/words", { headers })).json();
  await page.request.delete(`/api/words/${wordId}`, { headers });
});
