import { expect, test } from "@playwright/test";
import { EMAIL, login, PASSWORD } from "./login";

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
  const mailbox = "http://127.0.0.1:54324/api/v1";
  const inbox = `${mailbox}/search?query=to:${EMAIL}`;
  await request.delete(inbox); // 지난 테스트의 메일

  await page.goto("/");
  await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
  await page.getByLabel("이메일").fill(EMAIL);
  await page.getByRole("button", { name: "재설정 링크 받기" }).click();
  await expect(page.getByText("링크를 메일로 보냈습니다")).toBeVisible();

  const messages = async () => (await (await request.get(inbox)).json()).messages;
  await expect.poll(async () => (await messages()).length).toBe(1);
  const mail = await (await request.get(`${mailbox}/message/${(await messages())[0].ID}`)).json();
  await page.goto(/href="([^"]+)"/.exec(mail.HTML)![1]!.replaceAll("&amp;", "&"));
  await page.getByLabel("새 비밀번호").fill(PASSWORD + "-2");
  await page.getByRole("button", { name: "비밀번호 바꾸기" }).click();
  await expect(page).not.toHaveURL(/reset-password/);

  // 다음 테스트를 위해 되돌린다.
  await page.goto("/reset-password");
  await page.getByLabel("새 비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "비밀번호 바꾸기" }).click();
  await expect(page).not.toHaveURL(/reset-password/);
});
