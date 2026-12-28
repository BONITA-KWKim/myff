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
  for (const code of ["es-ES", "fr-FR"]) {
    await page.getByLabel("학습 언어").selectOption(code);
    await page.getByRole("button", { name: "저장" }).click();
    await expect(page.getByRole("button", { name: code === "es-ES" ? /^스페인어/ : /^프랑스어/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
  await page.getByRole("button", { name: /^스페인어/ }).click();
  await expect(page.getByLabel("학습 언어")).toHaveValue("es-ES");

  await page.getByRole("link", { name: "단어장", exact: true }).click();
  await page.getByRole("button", { name: /^프랑스어/ }).click();
  await expect(page.getByRole("button", { name: /^1세트/ })).toBeVisible();
  await page.getByRole("button", { name: /^스페인어/ }).click();
  await expect(page.getByRole("button", { name: /^1세트/ })).toHaveCount(0);
});
