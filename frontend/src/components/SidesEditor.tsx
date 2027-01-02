import { type ReactNode, useState } from "react";
import type { Schemas } from "../api/client";
import { PART_NAMES, PARTS, type Sides, sidesName, togglePart } from "../sides";
import Dialog from "./Dialog";
import FaceEditor, { type EditProps } from "./FaceEditor";
import ImagePicker from "./ImagePicker";

const SIDES = [
  ["front", "앞면"],
  ["back", "뒷면"],
] as const;

type Props = EditProps & {
  sides: Sides;
  image: Schemas["ImageOut"] | null;
  imageQuery: string;
  onChange: (sides: Sides) => void;
  onImage: (image: Schemas["ImageOut"] | null) => void;
  children?: ReactNode; // 카드 이름 옆의 단추
};

/** 카드의 앞면과 뒷면에 바로 쓰고, 놓을 조각을 고른다. */
export default function SidesEditor({
  sides,
  image,
  imageQuery,
  onChange,
  onImage,
  children,
  ...fields
}: Props) {
  const [picking, setPicking] = useState(false); // 이미지를 고르는 창
  const empty = !sides.front.length && !sides.back.length;
  const [changed, setChanged] = useState(false); // 처음부터 있던 조각은 튀어나오지 않는다.
  const [startOpen] = useState(empty); // 첫 조각을 놓아도 목록이 접히지 않게 처음 값만 쓴다.
  return (
    <div className="flex flex-col gap-2" data-changed={changed || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="font-bold">{empty ? "직접 고르기" : sidesName(sides)}</h3>
        <div className="flex gap-3 text-[15px]">{children}</div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {SIDES.map(([side, label]) => (
          <section
            key={side}
            aria-label={label}
            className="flex min-w-0 sm:min-h-44 flex-col rounded-lg border border-line bg-sheet text-center shadow-[0_2px_0_var(--color-line)]"
          >
            <h4 className="border-b-2 border-on-accent-muted py-1.5 text-[13px] text-muted">
              {label}
            </h4>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-3">
              {sides[side].length ? (
                <FaceEditor
                  {...fields}
                  side={side}
                  sides={sides}
                  image={image}
                  onImage={() => setPicking(true)}
                />
              ) : (
                <p className="text-sm text-muted">아래에서 조각을 골라 주세요.</p>
              )}
            </div>
          </section>
        ))}
      </div>
      {picking && (
        <Dialog title="이미지 고르기" onClose={() => setPicking(false)}>
          <ImagePicker
            value={image}
            query={imageQuery}
            onChange={(next) => {
              onImage(next);
              setPicking(false);
            }}
          />
        </Dialog>
      )}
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
              <p aria-hidden className="w-full text-[13px] text-muted sm:hidden">
                {label}
              </p>
              {PARTS.map((part) => (
                <button
                  key={part}
                  type="button"
                  aria-pressed={sides[side].includes(part)}
                  className="min-h-11 cursor-pointer rounded-full border border-line px-3 text-sm text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
                  onClick={() => {
                    setChanged(true);
                    onChange(togglePart(sides, side, part));
                  }}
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
