import { expect, test, vi } from "vitest";
import { api } from "./client";

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signOut: vi.fn() }));
vi.mock("../auth", () => ({ supabase: { auth } }));

test("연결이 나빠 로그인을 갱신하지 못해도 로그아웃하지 않는다", async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: new Error("fetch failed") });
  vi.stubGlobal("fetch", async () => new Response('{"detail":"로그인이 필요합니다."}', { status: 401 }));

  await expect(api("/today")).rejects.toThrow("서버에 연결하지 못했습니다");
  expect(auth.signOut).not.toHaveBeenCalled();
});
