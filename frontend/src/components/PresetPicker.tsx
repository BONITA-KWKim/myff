import { type ReactNode, useState } from "react";
import { BASIC_PRESETS, BOOK_PRESETS, type Part, PARTS, type Sides, sidesKey } from "../sides";

type Props = {
  chosen: Sides[];
  onToggle: (sides: Sides) => void;
  onBlank: () => void;
};

/** 앞면과 뒷면의 조합을 그림으로 고른다. 여러 개를 고르면 그만큼 카드가 생긴다. */
export default function PresetPicker({ chosen, onToggle, onBlank }: Props) {
  const keys = chosen.map(sidesKey);
  const [startOpen] = useState(BOOK_PRESETS.some((p) => keys.includes(sidesKey(p))));
  const tiles = (presets: typeof BASIC_PRESETS) =>
    presets.map(({ name, hint, front, back }) => {
      const sides = { front, back };
      return (
        <button
          key={name}
          type="button"
          aria-pressed={keys.includes(sidesKey(sides))}
          className={TILE}
          onClick={() => onToggle(sides)}
        >
          <span aria-hidden className="mb-1.5 flex items-center gap-1.5">
            <MiniSide parts={front} />
            <span>→</span>
            <MiniSide parts={back} />
          </span>
          <b className="text-[15px] leading-snug">{name}</b>
          <span className="text-[13px] text-on-accent-muted group-aria-pressed:text-muted">
            {hint}
          </span>
        </button>
      );
    });

  return (
    <div>
      <div className={GRID}>{tiles(BASIC_PRESETS)}</div>
      <details open={startOpen}>
        <summary className="min-h-11 cursor-pointer content-center">
          Fluent Forever 추천 조합과 직접 고르기
        </summary>
        <div className={GRID}>
          {tiles(BOOK_PRESETS)}
          <button type="button" className={TILE} onClick={onBlank}>
            <span aria-hidden className="mb-1.5 flex items-center gap-1.5">
              <MiniSide parts={[]} />
              <span>→</span>
              <MiniSide parts={[]} />
            </span>
            <b className="text-[15px] leading-snug">직접 고르기</b>
            <span className="text-[13px] text-on-accent-muted">조각을 하나씩 놓기</span>
          </button>
        </div>
      </details>
    </div>
  );
}

/** 휴대폰에서는 고른 카드가 바로 아래에 보이게 한 줄로 놓고 옆으로 넘긴다. */
const GRID =
  "-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-2.5 sm:overflow-visible sm:px-0";
const TILE =
  "group flex w-40 shrink-0 cursor-pointer snap-start flex-col rounded-lg bg-slot p-2.5 text-left aria-pressed:bg-mist aria-pressed:text-ink sm:w-auto sm:min-w-0";

function MiniSide({ parts }: { parts: Part[] }) {
  // 소리와 내 기억은 거의 모든 뒷면에 있어, 다른 조각이 있으면 뺀다.
  const main = parts.filter((part) => part !== "note" && part !== "audio");
  const shown = PARTS.filter((part) => (main.length ? main : parts).includes(part));
  return (
    <span className="flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[5px] border border-line bg-sheet text-ink sm:h-[58px]">
      {shown.length ? shown.map((part) => <PartIcon key={part} part={part} />) : <b>?</b>}
    </span>
  );
}

const bar = (width: string, color = "bg-sage") => (
  <i className={`h-[3px] rounded-full ${width} ${color}`} />
);
const blank = <i className="h-2 w-3 rounded-[2px] border-[1.5px] border-jade" />;

function PartIcon({ part }: { part: Part }) {
  const row = (children: ReactNode) => (
    <span className="flex items-center gap-[3px]">{children}</span>
  );
  switch (part) {
    case "word":
      return <b className="font-word text-[15px] leading-none">Aa</b>;
    case "meaning":
      return <b className="text-[13px] leading-none">뜻</b>;
    case "definition":
      return (
        <span className="flex flex-col gap-[3px]">
          {bar("w-7")}
          {bar("w-5")}
        </span>
      );
    case "cloze":
      return row(<>{bar("w-2")}{blank}{bar("w-3")}</>);
    case "cloze_other":
      return row(<>{bar("w-2")}{bar("w-3", "bg-jade")}{blank}</>);
    case "gap":
      return row(<>{bar("w-2")}{bar("w-3")}</>);
    case "sentence":
      return row(<>{bar("w-2")}{bar("w-3", "bg-jade")}{bar("w-3")}</>);
    case "image":
      return (
        <svg viewBox="0 0 28 20" className="h-5 w-7">
          <rect x="1" y="1" width="26" height="18" rx="3" className="fill-sage-light" />
          <circle cx="8" cy="7" r="2.4" className="fill-sheet" />
          <path d="M3 18 11 10l5 5 4-4 6 7Z" className="fill-jade" />
        </svg>
      );
    case "audio":
      return (
        <svg viewBox="0 0 24 20" className="h-5 w-6 fill-none stroke-jade stroke-2">
          <path d="M3 7.5h3.5L12 3v14L6.5 12.5H3Z" className="fill-jade" strokeLinejoin="round" />
          <path d="M15.5 7a4.5 4.5 0 0 1 0 6M18.5 4.5a8 8 0 0 1 0 11" strokeLinecap="round" />
        </svg>
      );
    case "note":
      return bar("w-5");
  }
}
