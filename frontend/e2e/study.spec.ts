import { expect, test } from "@playwright/test";
import { login } from "./login";

// 테스트 서버는 AI·음성·이미지 검색을 꺼 두므로, 외부 서비스 없이도 카드를 만들고 복습할 수 있는지 함께 확인한다.
test("언어를 고르고, 카드를 만들고, 복습하면 다음 복습일이 정해진다", async ({ page }, info) => {
  const word = `perro${info.project.name}`; // 휴대폰·컴퓨터 테스트가 같은 DB를 쓴다

  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("es-ES");
  await page.getByRole("button", { name: "저장" }).click();

  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await page.goto(`/cards/new?word=${word}`);
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue(word);
  await page.getByLabel("뜻 (원문)").fill("Animal que ladra y vive con personas.");
  await page.getByLabel("뜻 (한국어)").fill("개");
  await page.getByLabel("내 기억 한 줄").fill("할머니 댁 흰둥이");

  // 처음에는 두 장이 골라져 있고, 이미지 없이는 이미지 카드를 만들 수 없다.
  await button("저장").click();
  await expect(page.getByText("2번째 카드: 앞면에 보여 줄 내용이 없습니다.")).toBeVisible();

  // 빈칸 카드: 앞면은 배우는 단어를, 뒷면은 다른 낱말을 가린다.
  await button(/^단어 → 뜻/).click();
  await button(/^이미지 → 단어/).click();
  await expect(page.getByText(/2번째 카드/)).toBeHidden();
  await button(/^빈칸 → 다른 빈칸/).click();
  await page.getByLabel("예문").fill(`Mi ${word} ladra mucho.`);
  await page.getByRole("group", { name: /다른 빈칸/ }).getByRole("button", { name: "ladra" }).click();
  await expect(page.getByRole("region", { name: "앞면" })).toContainText("ladra mucho.");
  await expect(page.getByRole("region", { name: "앞면" })).not.toContainText(word);
  await expect(page.getByRole("region", { name: "뒷면" })).toContainText(`Mi ${word}`);
  await expect(page.getByRole("region", { name: "뒷면" })).not.toContainText("ladra");
  await page.screenshot({ path: info.outputPath("new.png"), fullPage: true });
  await button("저장").click();
  await expect(page.getByText("카드 1장을 만들었습니다.")).toBeVisible();

  // 입력칸은 비고 고른 조합은 남는다. 이번에는 조각을 직접 골라 만든다.
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue("");
  await expect(button(/^빈칸 → 다른 빈칸/)).toHaveAttribute("aria-pressed", "true");
  await button(/^빈칸 → 다른 빈칸/).click();
  await page.getByText("Fluent Forever 추천 조합과 직접 고르기").click();
  await button(/^직접 고르기/).click();
  const place = (side: string, part: string) =>
    page
      .getByRole("group", { name: `${side}에 놓을 조각` })
      .getByRole("button", { name: part, exact: true });
  await place("앞면", "뜻 (한국어)").click();
  await expect(button("저장")).toBeDisabled();
  await place("뒷면", "단어").click();
  await page.getByLabel("단어", { exact: true }).fill(word);
  await page.getByLabel("뜻 (한국어)").fill("개");
  await button("저장").click();
  // 앞서 만들었다는 말이 남아 있으므로, 칸이 비는 것으로 저장이 끝났는지 본다.
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue("");

  await page.getByRole("link", { name: "오늘" }).click();
  await button(/학습 시작/).click();

  // 빈칸 카드: 한국어를 먼저 보고 맞힘 → 레벨 1 그대로라 한 바퀴 뒤에 다시 볼 수 있다.
  await expect(page.getByText("2장 중 1번째")).toBeVisible();
  await expect(page.getByText("빈칸에 들어갈 말은?")).toBeVisible();
  await expect(page.getByText(word)).toBeHidden();
  const side = (name: string) => page.locator(`section[aria-label="${name}"]`);
  await button("한국어 보기").click();
  await expect(side("앞면").getByText("개", { exact: true })).toBeVisible();
  await button("정답 보기").click();
  await expect(page.getByText(word)).toBeVisible();
  await expect(page.getByText("할머니 댁 흰둥이")).toBeVisible();
  await page.screenshot({ path: info.outputPath("back.png") });

  // 카드를 누를 때마다 앞뒤가 바뀐다. 안 보이는 면은 inert라 누르거나 읽을 수 없다.
  await expect(side("앞면")).toHaveAttribute("inert");
  await page.getByText("할머니 댁 흰둥이").click();
  await expect(side("뒷면")).toHaveAttribute("inert");
  await expect(side("앞면")).not.toHaveAttribute("inert");
  await page.getByText("빈칸에 들어갈 말은?").click();
  await expect(side("앞면")).toHaveAttribute("inert");
  await button("맞음").click();

  // 직접 고른 카드: 한국어 뜻이 앞면이라 따로 볼 단추가 없다.
  await expect(page.getByText("어떤 단어일까요?")).toBeVisible();
  await expect(page.getByText("개", { exact: true })).toBeVisible();
  await expect(button("한국어 보기")).toBeHidden();
  await button("정답 보기").click();
  await button("맞음").click();

  // 한 바퀴 끝: 남은 카드와 이유를 보여 준다. 그만해도 오늘 화면에서 다시 시작할 수 있다.
  await expect(page.getByRole("heading", { name: "2장을 다 봤어요" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveText(/perro.*빈칸 → 다른 빈칸 · 한국어를 먼저 봤어요/);
  await page.screenshot({ path: info.outputPath("round-end.png") });
  await button("오늘은 그만").click();
  await expect(page.getByRole("heading", { name: "오늘은 1장이에요" })).toBeVisible();
  await button("학습 시작").click();

  // 틀리면 다시 보기를 고를 수 있고, 다시 나온 카드를 바로 맞히면 끝난다.
  await button("정답 보기").click();
  await button("틀림").click();
  await expect(page.getByText("틀렸어요")).toBeVisible();
  await button("1장 다시 보기").click();
  await expect(page.getByText("다시 보기", { exact: true })).toBeVisible();
  await expect(page.getByText("빈칸에 들어갈 말은?")).toBeVisible();
  await button("정답 보기").click();
  await button("맞음").click();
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
