import type { ReactNode } from "react";
import { sidesName } from "../sides";
import type { Round } from "../study";

/** 새로 나타난 내용을 화면 낭독기가 읽도록 초점을 옮긴다. */
const focus = (element: HTMLElement | null) => element?.focus();

type Props = { round: Round; undo: ReactNode; onRepeat: () => void; onStop: () => void };

/** 한 바퀴를 마친 뒤 남은 카드를 보여 주고, 오늘 더 볼지 고르게 한다. */
export default function RoundEnd({ round: { cards, again }, undo, onRepeat, onStop }: Props) {
  const done = cards.length - again.length;
  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-5">
      <div>
        <h1
          ref={focus}
          tabIndex={-1}
          className="text-[28px] leading-tight font-bold tracking-tight outline-none"
        >
          {cards.length}장을 다 봤어요
        </h1>
        <p className="text-muted">
          {done > 0 && `${done}장은 오늘 끝났어요. `}아래 {again.length}장은 아직 1칸에 있어요.
        </p>
      </div>
      <ul className="border-t border-line">
        {again.map(({ card, correct }) => (
          <li
            key={card.id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line py-3"
          >
            <span className="font-word text-xl font-bold wrap-anywhere">{card.shown_word}</span>
            <span className="text-[15px] text-muted">
              {sidesName({ front: card.front_parts, back: card.back_parts })} ·{" "}
              {correct ? "한국어를 먼저 봤어요" : "틀렸어요"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        오늘은 그만해도 사라지지 않아요. 다음에 학습할 때 다시 나와요.
      </p>
      {undo}
      {/* 남은 카드가 많아도 버튼이 보이게 화면 아래에 붙여 둔다. */}
      <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] grid gap-3 bg-paper py-3 sm:bottom-0">
        <button type="button" className="btn btn-primary h-14 text-lg" onClick={onRepeat}>
          {again.length}장 다시 보기
        </button>
        <button type="button" className="btn h-14 text-lg" onClick={onStop}>
          오늘은 그만
        </button>
      </div>
    </div>
  );
}
