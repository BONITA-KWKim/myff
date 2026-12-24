import { expect, type Page, test } from "@playwright/test";

const EMAIL = "e2e@example.com";
const PASSWORD = "e2e-local-only";

export async function login(page: Page, path = "/", password = PASSWORD) {
  await page.goto(path);
  await page.getByLabel("이메일").fill(EMAIL);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
}

test("비밀번호가 틀리면 이유를 알려 준다", async ({ page }) => {
  await login(page, "/", "wrong-password");
  await expect(page.getByText("이메일이나 비밀번호가 맞지 않습니다.")).toBeVisible();
});

test("로그인하면 가려던 화면이 열리고, 새로고침해도 유지된다", async ({ page }) => {
  await login(page, "/settings");
  await expect(page.getByRole("heading", { name: "설정" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "설정" })).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
});

test("메일로 받은 링크에서 비밀번호를 새로 정한다", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
  await page.getByLabel("이메일").fill(EMAIL);
  await page.getByRole("button", { name: "재설정 링크 받기" }).click();
  await expect(page.getByText("링크를 메일로 보냈습니다")).toBeVisible();

  const mailbox = "http://127.0.0.1:54324/api/v1";
  const { messages } = await (await request.get(`${mailbox}/search?query=to:${EMAIL}`)).json();
  const mail = await (await request.get(`${mailbox}/message/${messages[0].ID}`)).json();
  await page.goto(/href="([^"]+)"/.exec(mail.HTML)![1]!.replaceAll("&amp;", "&"));
  await page.getByLabel("새 비밀번호").fill(PASSWORD + "-2");
  await page.getByRole("button", { name: "비밀번호 바꾸기" }).click();
  await expect(page).toHaveURL("http://localhost:5174/");

  // 다음 테스트를 위해 되돌린다.
  await page.goto("/reset-password");
  await page.getByLabel("새 비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "비밀번호 바꾸기" }).click();
  await expect(page).toHaveURL("http://localhost:5174/");
});
