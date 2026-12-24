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
