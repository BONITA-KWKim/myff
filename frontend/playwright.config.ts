import { defineConfig, devices } from "@playwright/test";

// 먼저 `npx supabase start`가 필요하다. 개발용 서버·DB와 겹치지 않는 포트와 DB를 쓴다.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { baseURL: "http://localhost:5174", channel: "chrome", screenshot: "only-on-failure" },
  projects: [
    { name: "computer", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"] },
  ],
  webServer: [
    {
      command: "uv run python -m tests.e2e_server",
      cwd: "../backend",
      url: "http://127.0.0.1:8001/openapi.json",
      timeout: 60_000,
    },
    {
      command: "npx vite --port 5174 --strictPort",
      env: { API_URL: "http://127.0.0.1:8001" },
      url: "http://localhost:5174",
    },
  ],
});
