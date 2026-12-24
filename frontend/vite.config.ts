import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "..", // 저장소 맨 위의 .env를 함께 쓴다. VITE_로 시작하는 값만 화면에 들어간다.
  server: {
    proxy: { "/api": process.env.API_URL ?? "http://127.0.0.1:8000" },
  },
  test: { include: ["src/**/*.test.ts"] },
});
