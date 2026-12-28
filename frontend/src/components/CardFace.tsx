import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Schemas } from "../api/client";
import {
  type Content,
  has,
  hiddenWords,
  type Part,
  PART_NAMES,
  PARTS,
  segments,
  withoutBlank,
} from "../sides";
import AudioButton from "./AudioButton";

/** 지금 배우는 언어. 하이픈으로 나누거나 낱말을 가를 때 쓴다. */
export function useLanguage() {
  const settings = useQueryClient().getQueryData<Schemas["SettingsOut"]>(["settings"]);
  return settings?.language_code ?? undefined;
}

/** 문장에서 blanked의 빈칸은 가리고, marked의 빈칸이던 낱말은 도드라지게 한다. */
function Sentence({
  text,
  blanked = "",
  marked = "",
}: {
  text: string;
  blanked?: string;
  marked?: string;
}) {
  const parts = segments(text, useLanguage());
  const hidden = hiddenWords(parts, blanked);
  const strong = hiddenWords(parts, marked);
  // 문장을 고쳐 빈칸 문장과 어긋났으면 쓴 그대로 보여 준다.
  if (blanked && !hidden.length) return blanked;
  return parts.map((part, i) =>
    hidden.includes(i) ? (
      <span key={i} className="mx-0.5 border-b-[3px] border-jade bg-soft px-[1.1em]">
        <span className="sr-only">빈칸</span>&nbsp;
      </span>
    ) : strong.includes(i) ? (
      <strong key={i} className="text-jade">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

type Props = {
  parts: Part[];
  card: Content;
  marked?: string; // 이 빈칸 문장에서 가렸던 낱말을 도드라지게 한다.
  draft?: boolean; // 만들고 있는 카드. 작게 그리고, 비어 있는 조각의 자리를 보여 준다.
};

/** 카드 한 면의 내용 */
export default function CardFace({ parts, card, marked, draft = false }: Props) {
  const lang = useLanguage();
  const sentence = `font-word font-bold ${draft ? "text-base" : "text-2xl"}`;

  const piece = (part: Part): ReactNode => {
    if (draft && part === "audio") {
      return (
        <span className="rounded-full bg-soft px-3 py-1 text-[13px] text-muted">소리 듣기</span>
      );
    }
    if (draft && !has(part, card)) {
      return (
        <span
          className={`grid w-full place-items-center rounded-md border border-dashed border-sage px-2 text-[13px] text-muted ${part === "image" ? "h-20" : "min-h-9"}`}
        >
          {PART_NAMES[part]}
        </span>
      );
    }
    switch (part) {
      case "image":
        return (
          <figure>
            <img
              src={card.image_url!}
              alt="카드 그림"
              className={`rounded-md ${draft ? "max-h-28" : "max-h-56"}`}
            />
            {!draft && card.image_attribution && (
              <figcaption className="text-xs text-muted">{card.image_attribution}</figcaption>
            )}
          </figure>
        );
      case "cloze":
        return (
          <p lang={lang} className={sentence}>
            <Sentence text={card.sentence} blanked={card.cloze_front} marked={marked} />
          </p>
        );
      case "cloze_other":
        return (
          <p lang={lang} className={sentence}>
            <Sentence text={card.sentence} blanked={card.cloze_other} marked={marked} />
          </p>
        );
      case "gap":
        return (
          <p lang={lang} className={sentence}>
            {withoutBlank(card.cloze_front)}
          </p>
        );
      case "sentence":
        return (
          <p lang={lang} className={sentence}>
            <Sentence text={card.sentence} marked={marked || card.cloze_front} />
          </p>
        );
      case "word":
        return (
          <p
            lang={lang}
            className={`font-word leading-tight font-bold hyphens-auto ${draft ? "text-2xl" : "text-[46px]"}`}
          >
            {card.shown_word}
          </p>
        );
      case "audio":
        return <AudioButton url={card.word_audio_url} label="단어" />;
      case "definition":
        return (
          <p lang={lang} className={`font-word ${draft ? "text-sm" : "text-xl"}`}>
            {card.definition_target}
          </p>
        );
      case "meaning":
        return (
          <p lang="ko" className={draft ? "text-sm" : "text-lg"}>
            {card.meaning_ko}
          </p>
        );
      case "note":
        return (
          <p className={`text-muted ${draft ? "text-[13px]" : ""}`}>내 기억: {card.personal_note}</p>
        );
    }
  };

  return PARTS.filter((part) => parts.includes(part)).map((part) => (
    <div key={part} className="flex max-w-full min-w-0 flex-col items-center has-[>span.grid]:w-full">
      {piece(part)}
    </div>
  ));
}
