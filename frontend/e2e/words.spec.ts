import { expect, test } from "@playwright/test";
import { login } from "./login";

// 휴대폰·컴퓨터 테스트가 같은 DB를 쓰므로, 두 번째에는 단어가 이미 들어 있다.
test("단어를 세트와 격자로 넘겨 보고, 카드를 만들러 갔다 와도 보던 자리가 남는다", async ({ page }) => {
  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("fr-FR");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  const add = page.getByRole("button", { name: "상위 500개" });
  await expect(page.getByRole("heading", { level: 1, name: /비어 있어요|가운데/ })).toBeVisible();
  if (!(await add.isVisible())) await page.getByText("단어 넣기", { exact: true }).click();
  await add.click();
  await expect(page.getByText(/새 단어 \d+개를 넣었습니다/)).toBeVisible();

  const tiles = page.getByRole("main").getByRole("link", { name: /카드 만들기$/ });
  await page.getByRole("button", { name: /^2세트/ }).click();
  await expect(page.getByRole("heading", { name: "2세트" })).toBeVisible();
  await expect(tiles).toHaveCount(12);
  await page.getByRole("button", { name: "4×5" }).click();
  await expect(tiles).toHaveCount(20);
  const firstLabel = () => tiles.first().getAttribute("aria-label");
  const firstPage = await firstLabel();
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByRole("button", { name: "2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/set=2&page=2$/);

  // 다음 쪽을 부르는 동안에는 이전 쪽이 보인다.
  await expect.poll(firstLabel).not.toBe(firstPage);
  const word = (await firstLabel())!.replace(" 카드 만들기", "");
  await tiles.first().click();
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue(word);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "2세트" })).toBeVisible();
  await expect(page.getByRole("link", { name: `${word} 카드 만들기` })).toBeVisible();

  // l', qu' 같은 조각은 단어로 들어오지 않는다.
  await page.getByRole("searchbox", { name: "단어 검색" }).fill("qu");
  await page.getByRole("button", { name: "찾기" }).click();
  await expect(page.getByRole("link", { name: "que 카드 만들기", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "qu 카드 만들기", exact: true })).toHaveCount(0);
});

test("메뉴에서 언어를 바꾸면 단어와 설정이 그 언어로 바뀐다", async ({ page }) => {
  await login(page, "/settings");
  const wordbook = page.getByLabel("단어장 전환");
  for (const code of ["es-ES", "fr-FR"]) {
    await page.getByLabel("학습 언어").selectOption(code);
    await page.getByRole("button", { name: "저장" }).click();
    await expect(wordbook).toHaveValue(code);
  }
  await wordbook.selectOption("es-ES");
  await expect(page.getByLabel("학습 언어")).toHaveValue("es-ES");

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  await wordbook.selectOption("fr-FR");
  await expect(page.getByRole("button", { name: /^1세트/ })).toBeVisible();
  await wordbook.selectOption("es-ES");
  await expect(page.getByRole("button", { name: /^1세트/ })).toHaveCount(0);
});

test("단어장을 숨기면 드롭박스에서 사라지고 다시 켜면 돌아온다", async ({ page }) => {
  await login(page, "/settings");
  const wordbook = page.getByLabel("단어장 전환");
  for (const code of ["es-ES", "fr-FR"]) {
    await page.getByLabel("학습 언어").selectOption(code);
    await page.getByRole("button", { name: "저장" }).click();
    await expect(wordbook).toHaveValue(code);
  }
  const spanish = page.getByRole("checkbox", { name: "스페인어(스페인)" });
  const option = wordbook.locator('option[value="es-ES"]');
  // 저장이 끝나야 체크 상태가 남으므로 uncheck() 대신 누르고 기다린다.
  await spanish.click();
  await expect(option).toHaveCount(0);
  await expect(spanish).not.toBeChecked();
  await spanish.click();
  await expect(option).toHaveCount(1);
  await expect(spanish).toBeChecked();
});

test("목소리를 고르고 들어 보기를 누르면 그 목소리의 샘플을 부른다", async ({ page }) => {
  // e2e 서버는 TTS가 꺼져 있다.
  await page.route("**/api/voices/Puck", (route) => route.fulfill({ json: { url: "data:audio/mpeg;base64," } }));
  await login(page, "/settings");
  await page.getByLabel("목소리").selectOption("Puck");
  await page.getByRole("button", { name: "들어 보기" }).click();
  await expect(page.locator("audio")).toBeVisible();
});

test("글에서 뽑은 단어 가운데 아는 것을 한꺼번에 표시하고, 원래 문장으로 카드를 만든다", async ({ page }, info) => {
  const [cat, mouse] = [`gato${info.project.name}`, `rato${info.project.name}`];
  const sentence = `Meu ${cat} viu ${mouse}.`;
  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("pt-BR");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  const text = page.getByLabel("글에서 단어 뽑기");
  await expect(page.getByRole("heading", { level: 1, name: /비어 있어요|가운데/ })).toBeVisible();
  if (!(await text.isVisible())) await page.getByText("단어 넣기", { exact: true }).click();
  await text.fill(`Olá!\n${sentence} Fim.`);
  await page.getByRole("button", { name: "글에서 넣기" }).click();
  await expect(page.getByText(/새 단어 \d+개를 넣었습니다/)).toBeVisible();

  await page.getByRole("button", { name: "아는 단어 표시하기" }).click();
  await page.getByRole("button", { name: "이 화면 모두 고르기" }).click();
  const tile = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(tile(mouse)).toHaveAttribute("aria-pressed", "true");
  await tile(cat).click();
  await expect(tile(cat)).toHaveAttribute("aria-pressed", "false");
  await page.screenshot({ path: info.outputPath("marking.png") });
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("link", { name: `${mouse}, 아는 단어, 카드 만들기` })).toBeVisible();
  await page.screenshot({ path: info.outputPath("known.png"), fullPage: true });

  await page.getByRole("link", { name: `${cat} 카드 만들기`, exact: true }).click();
  await expect(page.getByText("글에서 만난 문장")).toBeVisible();
  await expect(page.getByText(sentence)).toBeVisible();
  // e2e 서버는 AI가 꺼져 있어, 함께 보내는지만 본다.
  const asked = page.waitForRequest("**/api/cards/draft");
  await page.getByRole("button", { name: "AI 초안 받기" }).click();
  expect((await asked).postDataJSON()).toEqual({ word: cat, sentence });

  await page.getByRole("button", { name: /^빈칸 → 다른 빈칸/ }).click();
  await page.getByRole("button", { name: "이 문장을 예문으로 쓰기" }).click();
  const front = page.getByRole("group", { name: "빈칸 문장", exact: true });
  await expect(front.getByRole("button", { name: mouse })).toBeVisible();
  const blank = front.getByRole("button", { name: cat });
  await expect(blank).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: info.outputPath("sentence.png"), fullPage: true });

  // 다른 단어를 쓰면 문장은 사라진다.
  await page.getByLabel("단어", { exact: true }).fill("outra");
  await expect(page.getByText("글에서 만난 문장")).toBeHidden();
});
