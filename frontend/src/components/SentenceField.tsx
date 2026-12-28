import { hiddenWords, hide, hideWords, isWord, segments } from "../sides";
import { useLanguage } from "./CardFace";

export type SentenceValue = Record<"sentence" | "cloze_front" | "cloze_other", string>;

type Props = {
  value: SentenceValue;
  word: string; // 문장에 이 단어가 있으면 앞면 빈칸으로 삼는다.
  onChange: (value: SentenceValue) => void;
};

/** 문장을 쓰고 낱말을 눌러 빈칸을 고른다. */
export default function SentenceField({ value, word, onChange }: Props) {
  const lang = useLanguage();
  const parts = segments(value.sentence, lang);
  const front = hiddenWords(parts, value.cloze_front);
  const other = hiddenWords(parts, value.cloze_other);

  /** 문장을 고쳐도 이미 고른 빈칸은 같은 낱말을 따라간다. */
  function write(sentence: string) {
    const next = segments(sentence, lang);
    const follow = (indexes: number[]) => hideWords(next, indexes.map((i) => parts[i]!));
    onChange({
      sentence,
      cloze_front: follow(front) || hideWords(next, [word]),
      cloze_other: follow(other),
    });
  }

  const picker = (
    label: string,
    name: "cloze_front" | "cloze_other",
    mine: number[],
    taken: number[],
  ) => (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <p className="text-[15px] text-muted">{label}</p>
      <p lang={lang} className="flex flex-wrap items-center font-word text-lg">
        {parts.map((part, i) =>
          isWord(part) ? (
            <button
              key={i}
              type="button"
              aria-pressed={mine.includes(i)}
              disabled={taken.includes(i)}
              className="min-h-11 cursor-pointer rounded-md px-1.5 underline decoration-line decoration-2 underline-offset-4 aria-pressed:bg-accent aria-pressed:text-on-accent aria-pressed:no-underline disabled:cursor-default disabled:text-muted disabled:no-underline"
              onClick={() =>
                onChange({
                  ...value,
                  [name]: hide(parts, mine.includes(i) ? mine.filter((n) => n !== i) : [...mine, i]),
                })
              }
            >
              {part}
            </button>
          ) : (
            <span key={i} className="whitespace-pre">
              {part.trim()}
            </span>
          ),
        )}
      </p>
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        예문
        <textarea
          className="field"
          rows={2}
          maxLength={1000}
          value={value.sentence}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {value.sentence.trim() && (
        <>
          {picker("첫째 빈칸으로 만들 낱말을 누르세요", "cloze_front", front, other)}
          {picker("다른 빈칸으로 만들 낱말을 누르세요", "cloze_other", other, front)}
        </>
      )}
    </div>
  );
}
