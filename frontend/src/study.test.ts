import { describe, expect, test } from "vitest";
import type { Schemas } from "./api/client";
import { ifCorrect, nextQueue, refreshed } from "./study";

const card = (id: string, level = 3) => ({ id, level }) as Schemas["CardOut"];
const TODAY = "2026-12-24";

function answer(status: Schemas["ReviewOut"]["status"], level: number, due_on: string | null) {
  return nextQueue([card("a"), card("b")], { card_id: "a", status, level, due_on }, TODAY);
}

describe("nextQueue", () => {
  test("오늘 다시 볼 카드는 새 레벨로 줄 끝에 넣는다", () => {
    const queue = answer("active", 1, TODAY);
    expect(queue.map((c) => [c.id, c.level])).toEqual([
      ["b", 3],
      ["a", 1],
    ]);
  });

  test("다음 복습일이 뒤면 뺀다", () => {
    expect(answer("active", 4, "2027-01-01").map((c) => c.id)).toEqual(["b"]);
  });

  test("졸업하거나 고칠 카드가 되면 뺀다", () => {
    expect(answer("graduated", 7, null).map((c) => c.id)).toEqual(["b"]);
    expect(answer("rework", 1, null).map((c) => c.id)).toEqual(["b"]);
  });
});

test("새 주소를 쓰되, 틀려서 내려간 레벨은 되돌리지 않는다", () => {
  const card = { id: "a", level: 1, image_url: "old" } as Schemas["CardOut"];
  const today = { reviews: [{ ...card, level: 5, image_url: "new" }], new_cards: [] } as unknown;
  expect(refreshed(card, today as Schemas["TodayOut"])).toMatchObject({ level: 1, image_url: "new" });
});

test("맞히면 갈 칸과 다시 나올 날을 알려 준다", () => {
  expect(ifCorrect(1, false)).toBe("맞히면 2칸으로 가고 2일 뒤에 다시 나와요.");
  expect(ifCorrect(6, false)).toBe("맞히면 7칸으로 가고 64일 뒤에 다시 나와요.");
  expect(ifCorrect(7, false)).toBe("맞히면 졸업해요.");
  expect(ifCorrect(1, true)).toBe("맞혀도 1칸에 머물고 오늘 다시 나와요.");
  expect(ifCorrect(7, true)).toBe("맞혀도 7칸에 머물고 64일 뒤에 다시 나와요.");
});
