import { answerOf, type Content, hiddenWords, isWord, segments, type Sides } from "./sides";

/** 이 카드에서 직접 써 볼 수 있는 말. 낱말을 묻는 카드가 아니면 빈 글이다. */
export function typedAnswer(sides: Sides, card: Content, lang?: string | null): string {
  const { front, back } = sides;
  if (front.includes("cloze") || front.includes("cloze_other")) {
    const parts = segments(card.sentence, lang);
    const hidden = hiddenWords(parts, answerOf(sides, card));
    return hidden.reduce((text, at, i) => {
      if (!i) return parts[at]!;
      // 붙어 있는 낱말은 문장에 적힌 대로 잇고, 떨어진 낱말은 한 칸 띄운다.
      const between = parts.slice(hidden[i - 1]! + 1, at);
      return text + (between.some(isWord) ? " " : between.join("")) + parts[at];
    }, "");
  }
  const asksWord = back.includes("word") && !front.includes("gap") && !front.includes("word");
  return asksWord ? card.shown_word : "";
}

export type Piece = { text: string; kind: "same" | "extra" | "missing" };

/** 눈에 보이는 글자 하나씩으로 나눈다. 휴대폰 자판이 바꿔 넣는 둥근 작은따옴표도 같게 본다. */
function letters(text: string): string[] {
  const clean = text.normalize("NFC").replace(/’/g, "'").trim().replace(/\s+/g, " ");
  return [...new Intl.Segmenter().segment(clean)].map(({ segment }) => segment);
}

/** 쓴 말과 답을 한 줄로 합친다. 모두 same이면 맞게 쓴 것이다. */
export function compare(typed: string, answer: string): Piece[] {
  const a = letters(typed);
  const b = letters(answer);
  // 대소문자는 따지지 않는다. 악센트는 다른 글자다.
  const equal = (i: number, j: number) => a[i]!.toLowerCase() === b[j]!.toLowerCase();
  // common[i][j]: a의 i부터, b의 j부터 겹치는 가장 긴 길이
  const common = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i]![j] = equal(i, j)
        ? common[i + 1]![j + 1]! + 1
        : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);
    }
  }

  const pieces: Piece[] = [];
  const add = (kind: Piece["kind"], text: string) => {
    if (!text) return;
    const last = pieces.at(-1);
    if (last?.kind === kind) last.text += text;
    else pieces.push({ kind, text });
  };
  // 바꿔 쓴 자리는 잘못 쓴 글자를 먼저, 빠진 글자를 뒤에 보인다.
  let extra = "";
  let missing = "";
  const flush = () => {
    add("extra", extra);
    add("missing", missing);
    extra = missing = "";
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && equal(i, j)) {
      flush();
      add("same", b[j]!);
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && common[i + 1]![j]! >= common[i]![j + 1]!)) {
      extra += a[i++];
    } else {
      missing += b[j++];
    }
  }
  flush();
  return pieces;
}
