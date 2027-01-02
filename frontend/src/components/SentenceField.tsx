import { useRef, useState } from "react";
import { hiddenWords, hide, hideWords, isWord, type Part, PART_NAMES, segments } from "../sides";
import { useLanguage } from "./CardFace";

type Blank = "cloze_front" | "cloze_other";
export type SentenceValue = Record<"sentence" | Blank, string>;

type Props = {
  part: Part; // 문장을 보여 주는 네 가지 조각 가운데 하나
  blank: Blank; // 이 조각에서 낱말을 누르면 바뀌는 빈칸
  value: SentenceValue;
  answer: string; // 뒷면에서 답을 도드라지게 할 빈칸 문장
  word: string; // 문장에 이 단어가 있으면 앞면 빈칸으로 삼는다.
  onChange: (value: Partial<SentenceValue>) => void;
};

const HINTS: Partial<Record<Part, string>> = {
  gap: "낱말을 누르면 문장에서 빠져요.",
  sentence: "낱말을 누르면 도드라져요.",
};

/** 카드 위에서 문장을 쓰고, 낱말을 눌러 빈칸을 고른다. 빈칸은 여러 개 고를 수 있다. */
export default function SentenceField({ part, blank, value, answer, word, onChange }: Props) {
  const lang = useLanguage();
  const [writing, setWriting] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);
  const empty = !value.sentence.trim();
  const parts = segments(value.sentence, lang);
  const mine = hiddenWords(parts, value[blank]);
  const answers = hiddenWords(parts, answer);
  const other = blank === "cloze_front" ? "cloze_other" : "cloze_front";

  /** 문장을 고쳐도 이미 고른 빈칸은 같은 낱말을 따라간다. */
  function write(sentence: string) {
    const next = segments(sentence, lang);
    const follow = (blanked: string) =>
      hideWords(next, hiddenWords(parts, blanked).map((i) => parts[i]!));
    setWriting(true);
    onChange({
      sentence,
      cloze_front: follow(value.cloze_front) || hideWords(next, [word]),
      cloze_other: follow(value.cloze_other),
    });
  }

  function toggle(i: number) {
    const theirs = hiddenWords(parts, value[other]);
    onChange({
      [blank]: hide(parts, mine.includes(i) ? mine.filter((n) => n !== i) : [...mine, i]),
      // 다른 면의 빈칸이던 낱말은 이쪽으로 옮긴다.
      ...(theirs.includes(i) && { [other]: hide(parts, theirs.filter((n) => n !== i)) }),
    });
  }

  return (
    <div className="flex w-full flex-col items-center gap-1">
      {writing || empty ? (
        <textarea
          className={`${WRITE} font-word font-bold`}
          lang={lang}
          aria-label="예문"
          placeholder="예문 쓰기"
          enterKeyHint="done"
          rows={2}
          maxLength={1000}
          autoFocus={writing}
          value={value.sentence}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            setWriting(false);
            doneRef.current?.focus();
          }}
        />
      ) : (
        <>
          <div
            role="group"
            aria-label={PART_NAMES[part]}
            lang={lang}
            className="flex flex-wrap items-center justify-center font-word text-lg font-bold"
          >
            {parts.map((text, i) =>
              isWord(text) ? (
                <button
                  key={i}
                  type="button"
                  aria-pressed={mine.includes(i)}
                  disabled={!mine.includes(i) && answers.includes(i)}
                  className="min-h-11 cursor-pointer px-1 underline decoration-line decoration-2 underline-offset-4 hover:bg-soft aria-pressed:no-underline disabled:cursor-default disabled:text-jade disabled:no-underline sm:min-h-9"
                  onClick={() => toggle(i)}
                >
                  {!mine.includes(i) ? (
                    text
                  ) : part === "gap" ? (
                    <del className="text-muted">{text}</del>
                  ) : part === "sentence" ? (
                    <span className="text-jade">{text}</span>
                  ) : (
                    <>
                      <span className="sr-only">{text}</span>
                      <span
                        aria-hidden
                        className="inline-block border-b-[3px] border-jade bg-soft px-3 font-sans text-[13px] leading-6 font-normal text-muted pop-in"
                      >
                        빈칸
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <span key={i} className="whitespace-pre">
                  {text.trim()}
                </span>
              ),
            )}
          </div>
          <p className="text-[13px] text-muted">
            {HINTS[part] ?? "낱말을 누르면 빈칸이 돼요. 여러 개도 됩니다."}
          </p>
        </>
      )}
      {!empty && (
        <button
          ref={doneRef}
          type="button"
          className="min-h-11 cursor-pointer text-sm text-muted underline underline-offset-4"
          onClick={() => setWriting(!writing)}
        >
          {writing ? "다 썼어요" : "문장 고치기"}
        </button>
      )}
    </div>
  );
}

/** 카드 위에 바로 쓰는 칸. 종이의 줄처럼 밑줄만 긋고, 쓴 만큼 늘어난다. */
export const WRITE =
  "w-full resize-none border-b-2 border-sage-light bg-transparent px-2 py-1.5 text-center text-base outline-none focus:border-jade field-sizing-content placeholder:font-sans placeholder:font-normal placeholder:text-muted hover:bg-soft";
