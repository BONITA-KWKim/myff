import { type ReactNode, useState } from "react";
import {
  answerOf,
  type Content,
  PART_NAMES,
  PARTS,
  type Sides,
  sidesName,
  togglePart,
} from "../sides";
import CardFace from "./CardFace";

const SIDES = [
  ["front", "앞면"],
  ["back", "뒷면"],
] as const;

type Props = {
  sides: Sides;
  card: Content;
  onChange: (sides: Sides) => void;
  children?: ReactNode; // 카드 이름 옆의 단추
};

/** 카드의 앞면과 뒷면을 나란히 보여 주고, 놓을 조각을 고르게 한다. */
export default function SidesEditor({ sides, card, onChange, children }: Props) {
  const empty = !sides.front.length && !sides.back.length;
  const [startOpen] = useState(empty); // 첫 조각을 놓아도 목록이 접히지 않게 처음 값만 쓴다.
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="font-bold">{empty ? "직접 고르기" : sidesName(sides)}</h3>
        <div className="flex gap-3 text-[15px]">{children}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {SIDES.map(([side, label]) => (
          <section
            key={side}
            aria-label={label}
            className="flex min-h-44 min-w-0 flex-col rounded-lg border border-line bg-sheet text-center shadow-[0_2px_0_var(--color-line)]"
          >
            <h4 className="border-b-2 border-on-accent-muted py-1.5 text-[13px] text-muted">
              {label}
            </h4>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-3">
              {sides[side].length ? (
                <CardFace
                  draft
                  parts={sides[side]}
                  card={card}
                  marked={side === "back" ? answerOf(sides, card) : ""}
                />
              ) : (
                <p className="text-sm text-muted">아래에서 조각을 골라 주세요.</p>
              )}
            </div>
          </section>
        ))}
      </div>
      <details open={startOpen}>
        <summary className="min-h-11 cursor-pointer content-center text-[15px] text-muted">
          조각 바꾸기
        </summary>
        <div className="grid grid-cols-2 gap-2">
          {SIDES.map(([side, label]) => (
            <div
              key={side}
              role="group"
              aria-label={`${label}에 놓을 조각`}
              className="flex flex-wrap content-start gap-1.5"
            >
              {PARTS.map((part) => (
                <button
                  key={part}
                  type="button"
                  aria-pressed={sides[side].includes(part)}
                  className="min-h-11 cursor-pointer rounded-full border border-line px-3 text-sm text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
                  onClick={() => onChange(togglePart(sides, side, part))}
                >
                  {PART_NAMES[part]}
                </button>
              ))}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
