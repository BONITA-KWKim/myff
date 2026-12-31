import { expect, test } from "@playwright/test";
import { login } from "./login";

// 배포 서버(Vercel)는 4.5MB가 넘는 요청을 받지 않는다.
test("4MB가 넘는 사진은 줄여서 올린다", async ({ page }) => {
  // 테스트 서버에는 파일 저장소가 없어 업로드를 가로챈다.
  await page.route("**/api/images", (route) =>
    route.fulfill({
      status: 201,
      json: {
        id: "00000000-0000-4000-8000-000000000000",
        url: "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=",
      },
    }),
  );

  await login(page, "/settings");
  await page.getByLabel("학습 언어").selectOption("es-ES");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했습니다.")).toBeVisible();
  await page.goto("/cards/new");

  await page.getByRole("button", { name: "이미지 넣기" }).click();
  const input = page.getByLabel(/^내 파일 올리기/);
  await expect(input).toBeVisible();
  // 큰 파일은 테스트와 주고받지 않고 화면 안에서 만든다. 잡음은 거의 압축되지 않는다.
  const original = await input.evaluate(async (element: HTMLInputElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(canvas.width, canvas.height);
    // getRandomValues는 한 번에 65536바이트까지만 채운다.
    for (let i = 0; i < image.data.length; i += 65536) {
      crypto.getRandomValues(image.data.subarray(i, i + 65536));
    }
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/png"));
    // Chromium은 가로챈 요청 본문에서 파일 내용을 빼고 주므로, 보내는 크기는 화면 안에서 잰다.
    const send = window.fetch;
    window.fetch = async (url, init) => {
      if (init?.body instanceof FormData) {
        document.body.dataset.sent = String((await new Response(init.body).blob()).size);
      }
      return send(url, init);
    };
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "photo.png", { type: "image/png" }));
    element.files = transfer.files;
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return blob.size;
  });
  expect(original).toBeGreaterThan(4 * 1024 * 1024);

  // 올리면 창이 닫히고 카드에 보인다.
  await expect(page.getByAltText("이미지 바꾸기")).toBeVisible();
  await expect(input).toBeHidden();
  const sent = Number(await page.locator("body").getAttribute("data-sent"));
  expect(sent).toBeGreaterThan(0);
  expect(sent).toBeLessThan(4_500_000);
});
