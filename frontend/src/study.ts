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

/** 학습 한 바퀴. 카드마다 한 번만 나오고, 오늘 다시 볼 카드는 모아 두었다가 끝에 물어본다. */
export type Round = {
  cards: Card[];
  at: number; // 지금 보는 자리. cards.length면 다 본 것이다.
  again: { card: Card; correct: boolean }[]; // 맞혔는데도 있으면 한국어를 먼저 본 카드다.
  repeat: boolean; // 앞 바퀴에서 남은 카드를 다시 보는 중
};

export const newRound = (cards: Card[], repeat = false): Round => ({
  cards,
  at: 0,
  again: [],
  repeat,
});

/** 지금 카드에 답하고 다음으로 넘어간다. 오늘 다시 볼 카드는 서버가 알려 준 레벨로 모은다. */
export function answered(
  round: Round,
  { status, level, due_on }: Schemas["ReviewOut"],
  correct: boolean,
  today: string,
): Round {
  const card = { ...round.cards[round.at]!, status, level, due_on };
  // 날짜는 YYYY-MM-DD라 글자 순서가 날짜 순서다.
  const left = status === "active" && due_on !== null && due_on <= today;
  return {
    ...round,
    at: round.at + 1,
    again: left ? [...round.again, { card, correct }] : round.again,
  };
}

/** 보던 카드를 뺀다. 그 자리에 다음 카드가 온다. */
export const withoutCurrent = (round: Round): Round => ({
  ...round,
  cards: round.cards.filter((_, i) => i !== round.at),
});

/** 답을 직접 써 볼지 이 기기에 기억해 두는 이름. 켜면 "1"이다. */
export const TYPING_KEY = "type-answer";

/** 1~7칸에 들어간 카드가 다시 나올 때까지 걸리는 날. 서버의 srs.INTERVALS와 같다. */
export const INTERVALS = [0, 2, 4, 8, 16, 32, 64];

/** 맞히면 이 카드가 어떻게 되는지 알려 주는 말. 앞면에서 한국어를 봤으면 칸이 오르지 않는다. */
export function ifCorrect(level: number, usedKorean: boolean): string {
  const next = usedKorean ? level : level + 1;
  if (next > INTERVALS.length) return "맞히면 졸업해요.";
  const days = INTERVALS[next - 1];
  if (!days) return "맞혀도 1칸에 머물러요. 한 바퀴를 마친 뒤 다시 볼 수 있어요.";
  return usedKorean
    ? `맞혀도 ${level}칸에 머물고 ${days}일 뒤에 다시 나와요.`
    : `맞히면 ${next}칸으로 가고 ${days}일 뒤에 다시 나와요.`;
}
