import { describe, expect, test } from "vitest";
import type { Schemas } from "./api/client";
import { answered, ifCorrect, newRound, refreshed, withoutCurrent } from "./study";

const card = (id: string, level = 3) => ({ id, level }) as Schemas["CardOut"];
const TODAY = "2026-12-24";

type Out = Schemas["ReviewOut"];
const result = (status: Out["status"], level: number, due_on: string | null): Out => ({
  card_id: "a",
  status,
  level,
  due_on,
});

describe("answered", () => {
  const round = newRound([card("a"), card("b")]);

  test("오늘 다시 볼 카드는 줄에 넣지 않고 새 레벨로 모아 둔다", () => {
    const next = answered(round, result("active", 1, TODAY), false, TODAY);
    expect(next.cards.map((c) => c.id)).toEqual(["a", "b"]);
    expect(next.at).toBe(1);
    expect(next.again).toMatchObject([{ card: { id: "a", level: 1 }, correct: false }]);
  });

  test("계속 틀려도 한 바퀴에 한 번씩만 나온다", () => {
    const wrong = result("active", 1, TODAY);
    const end = answered(answered(round, wrong, false, TODAY), wrong, false, TODAY);
    expect(end.at).toBe(end.cards.length);
    expect(end.again.map(({ card }) => card.id)).toEqual(["a", "b"]);
  });

  test("다음 복습일이 뒤거나, 졸업하거나, 고칠 카드가 되면 모으지 않는다", () => {
    for (const [out, correct] of [
      [result("active", 4, "2027-01-01"), true],
      [result("graduated", 7, null), true],
      [result("rework", 1, null), false],
    ] as const) {
      expect(answered(round, out, correct, TODAY)).toMatchObject({ at: 1, again: [] });
    }
  });
});

test("보던 카드를 빼면 그 자리에 다음 카드가 온다", () => {
  const round = { ...newRound([card("a"), card("b"), card("c")]), at: 1 };
  const next = withoutCurrent(round);
  expect([next.at, next.cards.map((c) => c.id)]).toEqual([1, ["a", "c"]]);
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
  expect(ifCorrect(1, true)).toBe(
    "맞혀도 1칸에 머물러요. 한 바퀴를 마친 뒤 다시 볼 수 있어요.",
  );
  expect(ifCorrect(7, true)).toBe("맞혀도 7칸에 머물고 64일 뒤에 다시 나와요.");
});
