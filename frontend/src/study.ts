import type { Schemas } from "./api/client";

type Card = Schemas["CardOut"];

/**
 * 음성·이미지 주소는 한 시간만 유효하므로, 새로 불러온 카드가 있으면 그쪽을 쓴다.
 * 레벨은 줄에 있는 값이 맞다. 새로 불러오기 전에는 답하기 전의 레벨이 남아 있다.
 */
export function refreshed(card: Card, { reviews, new_cards }: Schemas["TodayOut"]): Card {
  const fresh = [...reviews, ...new_cards].find((c) => c.id === card.id);
  return { ...card, ...fresh, level: card.level };
}

/** 방금 답한 맨 앞 카드를 빼고, 오늘 다시 봐야 하면 서버가 알려 준 레벨로 줄 끝에 넣는다. */
export function nextQueue(queue: Card[], result: Schemas["ReviewOut"], today: string): Card[] {
  const [card, ...rest] = queue;
  if (!card) return rest;
  const { status, level, due_on } = result;
  // 날짜는 YYYY-MM-DD라 글자 순서가 날짜 순서다.
  if (status !== "active" || due_on === null || due_on > today) return rest;
  return [...rest, { ...card, status, level, due_on }];
}

/** 1~7칸에 들어간 카드가 다시 나올 때까지 걸리는 날. 서버의 srs.INTERVALS와 같다. */
export const INTERVALS = [0, 2, 4, 8, 16, 32, 64];

/** 맞히면 이 카드가 어떻게 되는지 알려 주는 말. 앞면에서 한국어를 봤으면 칸이 오르지 않는다. */
export function ifCorrect(level: number, usedKorean: boolean): string {
  const next = usedKorean ? level : level + 1;
  if (next > INTERVALS.length) return "맞히면 졸업해요.";
  const days = INTERVALS[next - 1];
  const when = days ? `${days}일 뒤에` : "오늘";
  return usedKorean
    ? `맞혀도 ${level}칸에 머물고 ${when} 다시 나와요.`
    : `맞히면 ${next}칸으로 가고 ${when} 다시 나와요.`;
}
