import { useState } from "react";
import type { Schemas } from "../api/client";
import { answerOf, type Content, type Part, PART_NAMES, PARTS, type Sides } from "../sides";
import { useLanguage } from "./CardFace";
import SentenceField, { type SentenceValue, WRITE } from "./SentenceField";

/** 카드에 바로 쓰는 글 조각과 그 내용이 담기는 곳 */
const WRITTEN = {
  definition: "definition_target",
  meaning: "meaning_ko",
  note: "personal_note",
} as const;
type Written = keyof typeof WRITTEN;

/** 비워 두어도 되는 칸. 한국어 뜻이 있는 카드에는 원문 뜻이 없어도 된다. */
const isExtra = (part: Part, { front, back }: Sides): part is Written =>
  part === "note" || (part === "definition" && [...front, ...back].includes("meaning"));

export type Fields = Record<(typeof WRITTEN)[Written], string> & SentenceValue;
export type EditProps = {
  card: Fields & Pick<Content, "shown_word">;
  word: string; // 예문에 이 단어가 있으면 앞면 빈칸으로 삼는다.
  onEdit: (fields: Partial<Fields>) => void;
};

type Props = EditProps & {
  side: keyof Sides;
  sides: Sides;
  image: Schemas["ImageOut"] | null;
  onImage: () => void;
};

/** 만들고 있는 카드 한 면. 그 자리를 눌러 바로 쓴다. */
export default function FaceEditor({ side, sides, card, word, image, onEdit, onImage }: Props) {
  const lang = useLanguage();
  const [opened, setOpened] = useState<Part[]>([]);
  const open = (part: Part) => opened.includes(part) || setOpened([...opened, part]);
  const parts = PARTS.filter((part) => sides[side].includes(part));
  const isClosed = (part: Part): part is Written =>
    isExtra(part, sides) && !opened.includes(part) && !card[WRITTEN[part]].trim();
  const closed = parts.filter(isClosed);

  const piece = (part: Part) => {
    switch (part) {
      case "word":
        return (
          <p lang={lang} className="font-word text-2xl leading-tight font-bold hyphens-auto">
            {card.shown_word || (
              <span className="font-sans text-sm font-normal text-muted">단어</span>
            )}
          </p>
        );
      case "audio":
        return (
          <span className="rounded-full bg-soft px-3 py-1 text-[13px] text-muted">소리 듣기</span>
        );
      case "image":
        return (
          <button
            type="button"
            className="grid min-h-20 w-full cursor-pointer place-items-center rounded-md border border-dashed border-sage p-1.5 text-sm text-muted hover:bg-soft"
            onClick={onImage}
          >
            {/* 파일 저장소가 멈춘 동안에는 주소가 비어 온다. */}
            {image?.url ? (
              <img src={image.url} alt="이미지 바꾸기" className="max-h-40 rounded-md" />
            ) : image ? (
              "이미지를 지금 불러올 수 없습니다. 저장해도 그대로 남습니다."
            ) : (
              "이미지 넣기"
            )}
          </button>
        );
      case "definition":
      case "meaning":
      case "note":
        return (
          <WrittenField
            part={part}
            card={card}
            onEdit={onEdit}
            className={`${WRITE} ${part === "definition" ? "font-word" : ""}`}
            placeholder={`${PART_NAMES[part]} 쓰기`}
            autoFocus={opened.includes(part)}
            // 쓰던 글을 다 지워도 칸이 사라지지 않게 한다.
            onFocus={() => open(part)}
          />
        );
      default: {
        const other =
          part === "cloze_other" || (part === "sentence" && sides.front.includes("cloze_other"));
        return (
          <SentenceField
            part={part}
            blank={other ? "cloze_other" : "cloze_front"}
            value={card}
            answer={side === "back" ? answerOf(sides, card) : ""}
            word={word}
            onChange={onEdit}
          />
        );
      }
    }
  };

  return (
    <>
      {parts
        .filter((part) => !isClosed(part))
        .map((part) => (
          <div
            key={part}
            className="flex w-full min-w-0 flex-col items-center in-data-changed:pop-in"
          >
            {piece(part)}
          </div>
        ))}
      {closed.length > 0 && (
        <div className="flex flex-wrap justify-center gap-x-2">
          {closed.map((part) => (
            <button
              key={part}
              type="button"
              className="min-h-11 cursor-pointer px-2 text-sm text-muted"
              onClick={() => open(part)}
            >
              <span aria-hidden>+ </span>
              {PART_NAMES[part]}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** 어느 카드에도 놓이지 않아 카드 위에서 쓸 수 없는 내용. 접어 둔다. */
export function HiddenFields({
  cards,
  card,
  onEdit,
}: Omit<EditProps, "word"> & { cards: Sides[] }) {
  const rest = (Object.keys(WRITTEN) as Written[]).filter(
    (part) => !cards.some(({ front, back }) => [...front, ...back].includes(part)),
  );
  if (!rest.length) return null;
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center text-[15px] text-muted">
        카드에 안 보이는 내용
      </summary>
      <div className="flex flex-col gap-4 pt-1">
        {rest.map((part) => (
          <div key={part} className="flex flex-col gap-1.5">
            <span aria-hidden>{PART_NAMES[part]}</span>
            <WrittenField part={part} card={card} onEdit={onEdit} className="field" />
          </div>
        ))}
      </div>
    </details>
  );
}

function WrittenField({
  part,
  card,
  onEdit,
  ...rest
}: Omit<EditProps, "word"> & {
  part: Written;
  className: string;
  placeholder?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
}) {
  const lang = useLanguage();
  return (
    <textarea
      {...rest}
      lang={part === "definition" ? lang : "ko"}
      aria-label={PART_NAMES[part]}
      rows={part === "definition" ? 2 : 1}
      maxLength={1000}
      value={card[WRITTEN[part]]}
      onChange={(e) => onEdit({ [WRITTEN[part]]: e.target.value })}
      // 줄을 바꿀 일이 없는 짧은 글이다.
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault();
      }}
    />
  );
}
