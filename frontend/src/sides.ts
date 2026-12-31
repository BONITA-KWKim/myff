import type { Schemas } from "./api/client";

type Card = Schemas["CardOut"];
export type Sides = Schemas["CardSides"];
export type Part = Sides["front"][number];

/** 카드 한 장에 보이는 내용. 저장하기 전의 카드도 같은 모양으로 그린다. */
export type Content = Pick<
  Card,
  | "shown_word"
  | "definition_target"
  | "meaning_ko"
  | "sentence"
  | "cloze_front"
  | "cloze_other"
  | "personal_note"
  | "image_url"
  | "image_attribution"
  | "word_audio_url"
>;

/** 카드에 놓을 수 있는 조각. 면 안에서는 언제나 이 순서로 보인다. */
export const PART_NAMES: Record<Part, string> = {
  image: "이미지",
  cloze: "빈칸 문장",
  gap: "단어를 뺀 문장",
  cloze_other: "다른 빈칸 문장",
  word: "단어",
  audio: "소리",
  definition: "뜻 (원문)",
  meaning: "뜻 (한국어)",
  sentence: "완성 문장",
  note: "내 기억",
};
export const PARTS = Object.keys(PART_NAMES) as Part[];
export const SENTENCE_PARTS: Part[] = ["cloze", "cloze_other", "gap", "sentence"];

type Preset = Sides & { name: string; hint: string };

export const BASIC_PRESETS: Preset[] = [
  {
    name: "단어 → 뜻",
    hint: "원문과 한국어 뜻",
    front: ["word"],
    back: ["audio", "definition", "meaning", "note"],
  },
  {
    name: "이미지 → 단어",
    hint: "그림을 보고 말하기",
    front: ["image"],
    back: ["word", "audio", "note"],
  },
  {
    name: "빈칸 → 다른 빈칸",
    hint: "뒷면이 앞면의 답",
    front: ["cloze"],
    back: ["cloze_other", "note"],
  },
  {
    name: "빈칸 + 이미지 → 다른 빈칸",
    hint: "그림을 단서로",
    front: ["image", "cloze"],
    back: ["cloze_other", "note"],
  },
];

/** Fluent Forever가 권하는 조합. 앞의 두 가지가 기본이고 나머지는 필요할 때 쓴다. */
export const BOOK_PRESETS: Preset[] = [
  {
    name: "빈칸 문장 → 단어",
    hint: "기본 카드",
    front: ["image", "cloze"],
    back: ["word", "audio", "sentence", "note"],
  },
  {
    name: "단어 → 예문",
    hint: "기본 카드",
    front: ["word"],
    back: ["image", "audio", "sentence", "note"],
  },
  {
    name: "단어 → 이미지",
    hint: "쉬운 단어를 처음 배울 때",
    front: ["word"],
    back: ["image", "audio", "note"],
  },
  {
    name: "소리 → 단어",
    hint: "철자가 어려울 때",
    front: ["audio"],
    back: ["image", "word", "note"],
  },
  {
    name: "빈칸 + 뜻 → 단어",
    hint: "뜻이 헷갈릴 때",
    front: ["image", "cloze", "definition"],
    back: ["word", "audio", "sentence", "note"],
  },
  {
    name: "단어 변화",
    hint: "기본형 → 알맞은 형태",
    front: ["cloze", "word"],
    back: ["sentence", "note"],
  },
  {
    name: "어순",
    hint: "단어가 들어갈 자리",
    front: ["gap", "word"],
    back: ["sentence", "note"],
  },
];

const inOrder = (parts: Part[]) => PARTS.filter((part) => parts.includes(part));
export const sidesKey = ({ front, back }: Sides) => `${inOrder(front)}>${inOrder(back)}`;

/** 카드 조합의 이름. 추천 조합이 아니면 조각 이름을 잇는다. */
export function sidesName(sides: Sides): string {
  const preset = [...BASIC_PRESETS, ...BOOK_PRESETS].find((p) => sidesKey(p) === sidesKey(sides));
  if (preset) return preset.name;
  const names = (parts: Part[]) =>
    inOrder(parts)
      .map((part) => PART_NAMES[part])
      .join(" + ");
  const main = sides.back.filter((part) => part !== "audio" && part !== "note");
  return `${names(sides.front)} → ${names(main.length ? main : sides.back)}`;
}

/** 조각을 한 면에 놓거나 뺀다. 다른 면에 있던 조각은 옮긴다. */
export function togglePart(sides: Sides, side: "front" | "back", part: Part): Sides {
  const without = {
    front: sides.front.filter((p) => p !== part),
    back: sides.back.filter((p) => p !== part),
  };
  return sides[side].includes(part) ? without : { ...without, [side]: [...without[side], part] };
}

/** 앞뒤를 바꾼 조합. 소리와 내 기억은 답을 알려 주므로 뒷면에 남긴다. */
export function flip({ front, back }: Sides): Sides {
  const hint = (part: Part) => part === "audio" || part === "note";
  const main = back.filter((part) => !hint(part));
  if (!main.length) return { front: back, back: front };
  return { front: main, back: [...front, ...back.filter(hint)] };
}

const hasBlank = (text: string) => text.includes("____");

/** 그 조각에 보여 줄 내용이 있는지 */
export function has(part: Part, card: Content): boolean {
  if (part === "image") return !!card.image_url;
  if (part === "audio") return !!card.word_audio_url;
  if (part === "cloze" || part === "gap") return hasBlank(card.cloze_front);
  if (part === "cloze_other") return hasBlank(card.cloze_other);
  const text = {
    word: card.shown_word,
    definition: card.definition_target,
    meaning: card.meaning_ko,
    sentence: card.sentence,
    note: card.personal_note,
  }[part];
  return !!text.trim();
}

/** 복습할 때 실제로 보일 조각. 내용이 없는 조각은 뺀다. */
export function shownSides(card: Content & Pick<Card, "front_parts" | "back_parts">): Sides {
  let front = card.front_parts.filter((part) => has(part, card));
  // 음성을 아직 만들지 못한 카드는 그림이나 설명을 대신 보여 준다.
  if (!front.length) {
    front = (["image", "definition"] as const).filter((part) => has(part, card)).slice(0, 1);
  }
  const back = card.back_parts.filter((part) => has(part, card) && !front.includes(part));
  return { front, back };
}

/** 앞면을 보고 무엇을 떠올려야 하는지 */
export function question({ front, back }: Sides): string {
  if (front.includes("cloze") || front.includes("cloze_other")) {
    return front.includes("word") ? "빈칸에 알맞은 형태는?" : "빈칸에 들어갈 말은?";
  }
  if (front.includes("gap")) return "이 단어는 어디에 들어갈까요?";
  if (front.includes("word") && back.includes("sentence")) return "이 단어로 문장을 만들어 보세요.";
  if (front.includes("word") || front.includes("sentence")) return "무슨 뜻일까요?";
  return "어떤 단어일까요?";
}

/** 뒷면에서 도드라지게 할 답. 앞면에서 가렸던 낱말이다. */
export const answerOf = (
  { front }: Sides,
  card: Pick<Content, "cloze_front" | "cloze_other">,
) =>
  front.includes("cloze_other") ? card.cloze_other : card.cloze_front;

/* ---- 빈칸 문장 ---- */

export const isWord = (segment: string) => /[\p{L}\p{N}]/u.test(segment);

/** 문장을 낱말과 그 사이의 글자로 나눈다. 이어 붙이면 원래 문장이다. */
export function segments(sentence: string, lang?: string | null): string[] {
  const segmenter = new Intl.Segmenter(lang ?? undefined, { granularity: "word" });
  const found = [...segmenter.segment(sentence)].map(({ segment }) => segment);
  // l'eau, j'aime는 뒷말만 빈칸으로 만들 수 있게 나눈다.
  return /^(fr|it)/.test(lang ?? "") ? found.flatMap((s) => s.split(/(?<=['’])/)) : found;
}

/** 빈칸 문장에서 가려진 낱말의 자리. 문장과 맞지 않으면 비어 있다. */
export function hiddenWords(parts: string[], blanked: string): number[] {
  const kept = blanked.split(/_{4,}/);
  const pattern = kept.map((text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")).join("(.+?)");
  const match = kept.length > 1 && new RegExp(`^${pattern}$`, "su").exec(parts.join(""));
  if (!match) return [];

  const gaps: [number, number][] = [];
  let end = 0;
  for (let i = 1; i < match.length; i++) {
    const start = end + kept[i - 1]!.length;
    end = start + match[i]!.length;
    gaps.push([start, end]);
  }
  let position = 0;
  return parts.flatMap((part, i) => {
    const from = position;
    position += part.length;
    return isWord(part) && gaps.some(([a, b]) => from < b && position > a) ? [i] : [];
  });
}

/** 고른 낱말을 빈칸으로 바꾼다. 고른 것이 없으면 빈 글이다. */
export function hide(parts: string[], indexes: number[]): string {
  if (!indexes.length) return "";
  return parts.map((part, i) => (indexes.includes(i) ? "____" : part)).join("");
}

/** 문장에서 words와 같은 낱말을 빈칸으로 바꾼다. */
export function hideWords(parts: string[], words: string[]): string {
  const wanted = words.map((word) => word.trim().toLowerCase());
  return hide(
    parts,
    parts.flatMap((part, i) => (isWord(part) && wanted.includes(part.toLowerCase()) ? [i] : [])),
  );
}

/** 빈칸 자리까지 없앤 문장. 어순을 묻는 카드에 쓴다. */
export function withoutBlank(blanked: string): string {
  return blanked
    .replace(/_{4,}/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ (?=[.,。、])/g, "")
    .trim();
}

