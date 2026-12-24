import type { Page } from "@playwright/test";

// backend/tests/e2e_server.py가 만드는 테스트 계정
export const EMAIL = "e2e@example.com";
export const PASSWORD = "e2e-local-only";

export async function login(page: Page, path = "/", password = PASSWORD) {
  await page.goto(path);
  await page.getByLabel("이메일").fill(EMAIL);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
}
