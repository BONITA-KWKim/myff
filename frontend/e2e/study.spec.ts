import { expect, test } from "@playwright/test";
import { login } from "./login";

// 테스트 서버는 AI·음성·이미지 검색을 꺼 두므로, 외부 서비스 없이도 카드를 만들고 복습할 수 있는지 함께 확인한다.
test("언어를 고르고, 카드를 만들고, 복습하면 다음 복습일이 정해진다", async ({ page }, info) => {
  const word = `perro${info.project.name}`; // 휴대폰·컴퓨터 테스트가 같은 DB를 쓴다
  const second = `gato${info.project.name}`; // 같은 단어의 카드는 하루에 한 장만 나온다

  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("es-ES");
  await page.getByRole("button", { name: "저장" }).click();

  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await page.goto(`/cards/new?word=${word}`);
  await expect(page.getByLabel("단어", { exact: true })).toHaveValue(word);
  // 저장 버튼은 내려가지 않아도 보이고, 비워도 되는 칸은 접혀 있다.
  await expect(button("카드 2장 저장")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("내 기억")).toHaveCount(0);
  await button("뜻 (원문)").click();
  await expect(page.getByLabel("뜻 (원문)")).toBeFocused();
  await page.getByLabel("뜻 (원문)").fill("Animal que ladra y vive con personas.");
  await page.getByLabel("뜻 (한국어)").fill("개");
  // 두 카드에 함께 있는 내용은 한 곳에만 쓰면 된다.
  await button("내 기억").first().click();
  await page.getByLabel("내 기억").first().fill("할머니 댁 흰둥이");
  await expect(page.getByLabel("내 기억").last()).toHaveValue("할머니 댁 흰둥이");

  // 처음에는 두 장이 골라져 있고, 이미지 없이는 이미지 카드를 만들 수 없다.
  await button("저장").click();
  await expect(page.getByText("2번째 카드: 앞면에 보여 줄 내용이 없습니다.")).toBeVisible();

  // 빈칸 카드: 앞면은 배우는 단어를, 뒷면은 다른 낱말을 가린다.
  // 새로 고른 카드는 맨 위에, 화면 안에 나온다.
  await button(/^빈칸 → 다른 빈칸/).click();
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText("빈칸 → 다른 빈칸");
  await expect(page.getByRole("region", { name: "앞면" }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/2번째 카드/)).toBeHidden();
  await button(/^단어 → 뜻/).click();
  await button(/^이미지 → 단어/).click();
  await page.getByLabel("예문").first().fill(`Mi ${word} ladra mucho.`);
  await page.keyboard.press("Enter");
  const blank = (side: string, name: string) =>
    page.getByRole("region", { name: side }).getByRole("button", { name, exact: true });
  await expect(blank("앞면", word)).toHaveAttribute("aria-pressed", "true");
  await expect(blank("뒷면", word)).toBeDisabled(); // 뒷면에서는 앞면의 답이다.
  // 빈칸은 여러 개 고를 수 있고, 다시 누르면 풀린다. 다른 면의 빈칸을 누르면 옮겨 온다.
  await blank("뒷면", "ladra").click();
  await blank("뒷면", "mucho").click();
  await blank("앞면", "Mi").click();
  await blank("앞면", "mucho").click();
  await expect(blank("앞면", "mucho")).toHaveAttribute("aria-pressed", "true");
  await expect(blank("뒷면", "mucho")).toHaveAttribute("aria-pressed", "false");
  await page.screenshot({ path: info.outputPath("blanks.png"), fullPage: true });
  await blank("앞면", "Mi").click();
  await blank("앞면", "mucho").click();
  await blank("뒷면", "mucho").click();
  // 문장을 고쳐도 고른 빈칸은 따라간다.
  await page.getByRole("button", { name: "문장 고치기" }).first().click();
  await expect(page.getByLabel("예문")).toBeFocused();
  await page.getByLabel("예문").fill(`Mi ${word} ladra muy mucho.`);
  await button("다 썼어요").click();
  await expect(blank("앞면", word)).toHaveAttribute("aria-pressed", "true");
  await expect(blank("뒷면", "ladra")).toHaveAttribute("aria-pressed", "true");
  await expect(blank("뒷면", "mucho")).toHaveAttribute("aria-pressed", "true");
  await expect(blank("뒷면", "muy")).toHaveAttribute("aria-pressed", "false");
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
  await page.getByLabel("단어", { exact: true }).fill(second);
  await page.getByLabel("뜻 (한국어)").fill("고양이");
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
  await button(/^맞음$/).click();

  // 직접 고른 카드: 한국어 뜻이 앞면이라 따로 볼 단추가 없다.
  await expect(page.getByText("어떤 단어일까요?")).toBeVisible();
  await expect(page.getByText("고양이", { exact: true })).toBeVisible();
  await expect(button("한국어 보기")).toBeHidden();
  await button("정답 보기").click();
  await button(/^맞음$/).click();

  // 한 바퀴 끝: 남은 카드와 이유를 보여 준다. 그만해도 오늘 화면에서 다시 시작할 수 있다.
  await expect(page.getByRole("heading", { name: "2장을 다 봤어요" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveText(/perro.*빈칸 → 다른 빈칸 · 한국어를 먼저 봤어요/);
  await page.screenshot({ path: info.outputPath("round-end.png") });
  await button("오늘은 그만").click();
  await expect(page.getByRole("heading", { name: "오늘은 1장이에요" })).toBeVisible();
  await button("학습 시작").click();

  // 틀리면 다시 보기를 고를 수 있고, 다시 나온 카드를 바로 맞히면 끝난다.
  await button("정답 보기").click();
  await button(/^틀림$/).click();
  await expect(page.getByText("틀렸어요")).toBeVisible();
  await button("1장 다시 보기").click();
  await expect(page.getByText("다시 보기", { exact: true })).toBeVisible();
  await expect(page.getByText("빈칸에 들어갈 말은?")).toBeVisible();
  await button("정답 보기").click();
  await button(/^맞음$/).click();
  await expect(page.getByText("오늘 학습을 모두 끝냈습니다.")).toBeVisible();

  // 두 장 모두 레벨 2, 이틀 뒤
  const due = await page.evaluate(async (lemmas) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
    const token = JSON.parse(localStorage.getItem(key)!).access_token;
    const get = (path: string) =>
      fetch(`/api${path}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
    const { date } = await get("/today");
    const found = lemmas.map(async (lemma) => {
      const [{ id }] = await get(`/words?q=${lemma}`);
      const [card] = await get(`/cards?word_id=${id}`);
      return [card.level, (Date.parse(card.due_on) - Date.parse(date)) / 86_400_000];
    });
    return Promise.all(found);
  }, [word, second]);
  expect(due).toEqual([
    [2, 2],
    [2, 2],
  ]);
});

test("답을 써 보고, 학습 중에 카드를 고치고, 방금 한 답을 되돌린다", async ({ page }, info) => {
  const [dog, cat] = [`Hund${info.project.name}`, `Katze${info.project.name}`];
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  page.on("dialog", (dialog) => dialog.accept());

  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("de-DE");
  await button("저장").click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();
  await page.getByLabel("답을 직접 써 보기").check();

  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
    return JSON.parse(localStorage.getItem(key)!).access_token as string;
  });
  const headers = { Authorization: `Bearer ${token}` };
  const make = (word: string, meaning_ko: string, ...cards: object[]) =>
    page.request.post("/api/cards", { headers, data: { word, meaning_ko, cards } });
  const toWord = { front: ["meaning"], back: ["word"] };
  await make(dog, "개", toWord, toWord);
  await make(cat, "고양이", toWord);

  // 같은 단어로 만든 두 번째 카드는 오늘 나오지 않는다.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "오늘은 2장이에요" })).toBeVisible();
  await button("학습 시작").click();

  // 쓰고 엔터를 누르면 뒤집히고, 틀린 글자와 빠진 글자를 보여 준다.
  const input = page.getByRole("textbox", { name: /답 쓰기$/ });
  await expect(input).toBeFocused();
  await page.keyboard.type(dog.replace("Hund", "hunt"));
  await page.screenshot({ path: info.outputPath("typing.png") });
  await page.keyboard.press("Enter");
  await expect(page.locator("del")).toHaveText("t");
  await expect(page.locator("ins")).toHaveText("d");
  await page.waitForTimeout(500); // 카드가 다 뒤집힌 뒤에 찍는다.
  await page.screenshot({ path: info.outputPath("typed.png") });

  // 고치고 돌아와도 보던 자리와 쓴 답이 그대로다.
  await button("카드 고치기").click();
  const editor = page.getByRole("dialog", { name: "카드 고치기" });
  await editor.getByLabel("뜻 (한국어)").fill("멍멍이");
  // 창 안에 연 이미지 창을 닫아도 고치던 창은 남는다.
  await editor.getByText("조각 바꾸기").click();
  const picture = editor
    .getByRole("group", { name: "뒷면에 놓을 조각" })
    .getByRole("button", { name: "이미지" });
  await picture.click();
  for (const close of [() => button("닫기").last().click(), () => page.keyboard.press("Escape")]) {
    await button("이미지 넣기").click();
    await expect(page.getByRole("dialog", { name: "이미지 고르기" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("image-dialog.png") });
    await close();
    await expect(page.getByRole("dialog", { name: "이미지 고르기" })).toBeHidden();
    await expect(editor.getByLabel("뜻 (한국어)")).toHaveValue("멍멍이");
  }
  await picture.click();
  await page.screenshot({ path: info.outputPath("edit-dialog.png") });
  await editor.getByRole("button", { name: "저장" }).click();
  await expect(editor).toBeHidden();
  await expect(page.locator("del")).toHaveText("t");
  await expect(page.locator('section[aria-label="앞면"]')).toContainText("멍멍이");

  // 잘못 누른 답을 되돌리면 그 카드로 돌아온다.
  await button(/^틀림$/).click();
  await expect(page.getByText("2장 중 2번째")).toBeVisible();
  await page.screenshot({ path: info.outputPath("undo.png") });
  await button("방금 ‘틀림’ 되돌리기").click();
  await expect(page.getByText("2장 중 1번째")).toBeVisible();
  await expect(page.getByText("멍멍이")).toBeVisible();
  await button("정답 보기").click();
  await button(/^맞음$/).click();

  // 마지막 카드에 답해 첫 화면으로 와도 되돌릴 수 있다.
  await expect(page.getByText("2장 중 2번째")).toBeVisible();
  await button("정답 보기").click();
  await button(/^맞음$/).click();
  await expect(page.getByText("오늘 학습을 모두 끝냈습니다.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("undo-end.png"), fullPage: true });
  await button("방금 ‘맞음’ 되돌리기").click();
  await expect(page.getByText("고양이")).toBeVisible();

  // 학습 중에 카드를 빼면 다음으로 넘어간다. 마지막 카드였으므로 끝난다.
  await button("정답 보기").click();
  await button("카드 고치기").click();
  await editor.getByRole("button", { name: "카드 빼기" }).click();
  await expect(page.getByText("오늘 학습을 모두 끝냈습니다.")).toBeVisible();

  const [{ id }] = await (await page.request.get(`/api/words?q=${dog}`, { headers })).json();
  const cards = await (await page.request.get(`/api/cards?word_id=${id}`, { headers })).json();
  expect(cards.map((c: { status: string; level: number }) => [c.status, c.level]).sort()).toEqual([
    ["active", 2],
    ["new", 1],
  ]);
});
