import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";
import { sidesName } from "../sides";
import { useLanguage } from "./CardFace";

type Word = Schemas["WordOut"];

// 행 × 열. 휴대폰에서는 열만 바꾸고 한 화면의 단어 수는 그대로 둔다.
export const SIZES = [
  {
    name: "3×4",
    count: 12,
    cols: "grid-cols-3 sm:grid-cols-4",
    tile: "h-[124px] sm:h-[152px]",
    word: "text-[17px] sm:text-[23px]",
  },
  {
    name: "4×5",
    count: 20,
    cols: "grid-cols-4 sm:grid-cols-5",
    tile: "h-[100px] sm:h-[122px]",
    word: "text-[13px] sm:text-xl",
  },
  {
    name: "5×6",
    count: 30,
    cols: "grid-cols-3 sm:grid-cols-6",
    tile: "h-[92px] sm:h-[104px]",
    word: "text-base sm:text-lg",
  },
] as const;

type Props = {
  words: Word[];
  size: (typeof SIZES)[number];
  // 아는 단어를 고르는 중에만 준다. changes는 아직 저장하지 않은 것(id → 아는 단어인지)이다.
  marking?: { changes: Map<string, boolean>; toggle: (word: Word) => void };
};

export default function WordGrid({ words, size, marking }: Props) {
  const [open, setOpen] = useState<Word | null>(null);
  // 긴 단어를 그 언어의 규칙대로 하이픈으로 나누려면 lang이 있어야 한다.
  const lang = useLanguage();
  const tile = `relative flex w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md px-1 pt-2 pb-3.5 text-center leading-tight sm:px-2 ${size.tile}`;
  const lemma = `line-clamp-2 max-w-full shrink-0 font-word hyphens-auto wrap-anywhere ${size.word}`;

  return (
    <>
      <ul className={`grid gap-2 sm:gap-3 ${size.cols}`}>
        {words.map((word) => (
          <li key={word.id} className="min-w-0">
            {word.status === "candidate" || word.status === "known" ? (
              marking ? (
                <MarkTile
                  word={word}
                  pressed={marking.changes.get(word.id) ?? word.status === "known"}
                  className={tile}
                  lemmaClass={lemma}
                  lang={lang}
                  onClick={() => marking.toggle(word)}
                />
              ) : (
                // 아는 단어도 카드를 만들 수 있다. 끝난 것이라 바탕을 비워 차분하게 보인다.
                <Link
                  className={`${tile} text-muted ${word.status === "known" ? "border border-line bg-sheet" : "bg-soft"}`}
                  to={`/cards/new?word=${encodeURIComponent(word.lemma)}`}
                  state={{ wordId: word.id, sentence: word.sentence }}
                  aria-label={
                    word.status === "known"
                      ? `${word.lemma}, 아는 단어, 카드 만들기`
                      : `${word.lemma} 카드 만들기`
                  }
                >
                  <span lang={lang} className={`${lemma} font-medium`}>
                    {word.lemma}
                  </span>
                  <span className="text-xs sm:text-sm">
                    {word.status === "known" ? "아는 단어" : "카드 만들기"}
                  </span>
                </Link>
              )
            ) : (
              <button
                type="button"
                className={`${tile} cursor-pointer border border-t-[3px] border-line bg-sheet disabled:cursor-default disabled:opacity-40 ${word.status === "graduated" ? "border-t-accent" : "border-t-on-accent-muted"}`}
                aria-label={`${word.lemma} 카드 보기`}
                disabled={!!marking}
                onClick={() => setOpen(word)}
              >
                {word.image_url && (
                  <img
                    className="h-[38%] min-h-0 max-w-full object-contain"
                    src={word.image_url}
                    alt=""
                    loading="lazy"
                  />
                )}
                <span lang={lang} className={`${lemma} font-bold`}>
                  {word.lemma}
                </span>
                <span className="w-full shrink-0 truncate text-xs text-muted sm:text-sm">{word.meaning_ko}</span>
                <span aria-hidden="true" className="absolute inset-x-2 bottom-1.5 flex gap-0.5">
                  {Array.from({ length: 7 }, (_, i) => (
                    <span
                      key={i}
                      className={`h-1 flex-1 rounded-sm ${word.status === "graduated" || i < (word.level ?? 0) ? "bg-jade" : "bg-sage-light"}`}
                    />
                  ))}
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {open && <WordDialog word={open} onClose={() => setOpen(null)} />}
    </>
  );
}

type MarkTileProps = {
  word: Word;
  pressed: boolean;
  className: string;
  lemmaClass: string;
  lang?: string;
  onClick: () => void;
};

/** 눌러서 아는 단어로 표시하거나 푼다. 색을 못 가려도 알 수 있게 체크 표시를 붙인다. */
function MarkTile({ word, pressed, className, lemmaClass, lang, onClick }: MarkTileProps) {
  return (
    <button
      type="button"
      className={`${className} cursor-pointer border-2 ${pressed ? "border-accent bg-accent text-on-accent" : "border-dashed border-sage bg-soft text-muted"}`}
      aria-pressed={pressed}
      aria-label={word.lemma}
      onClick={onClick}
    >
      <span lang={lang} className={`${lemmaClass} font-medium`}>
        {word.lemma}
      </span>
      <span className="text-xs sm:text-sm">{pressed ? "✓ 아는 단어" : "고르기"}</span>
    </button>
  );
}

function WordDialog({ word, onClose }: { word: Word; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="word-title"
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg border border-line bg-sheet p-5 text-ink backdrop:bg-ink/40"
      onClose={onClose}
    >
      <h2 id="word-title" className="font-word text-2xl font-bold wrap-anywhere">
        {word.lemma}
      </h2>
      {word.freq_rank !== null && (
        <p className="text-[15px] text-muted">빈도 {word.freq_rank.toLocaleString()}위</p>
      )}
      <div className="mt-3">
        <WordCards wordId={word.id} />
      </div>
      {/* 닫으면 브라우저가 누르던 칸으로 초점을 돌려준다. */}
      <form method="dialog" className="mt-4 flex justify-end">
        <button className="btn">닫기</button>
      </form>
    </dialog>
  );
}

function WordCards({ wordId }: { wordId: string }) {
  const cards = useQuery({
    queryKey: ["cards", { wordId }],
    queryFn: () => api<Schemas["CardOut"][]>(`/cards?word_id=${wordId}`),
  });

  if (cards.isPending) return <p role="status">불러오는 중…</p>;
  if (cards.isError)
    return (
      <p role="alert" className="text-wrong">
        {cards.error.message}
      </p>
    );
  if (cards.data.length === 0) return <p className="text-muted">카드가 없습니다.</p>;

  return (
    <ul className="border-t border-line">
      {cards.data.map((card) => (
        <li key={card.id}>
          <Link className="flex min-h-11 flex-wrap items-center gap-x-3 underline" to={`/cards/${card.id}`}>
            <span>{sidesName({ front: card.front_parts, back: card.back_parts })}</span>
            <span>{card.level}칸</span>
            <span>
              {card.status === "graduated"
                ? "졸업"
                : card.status === "rework"
                  ? "고치기 필요"
                  : `다음 복습 ${card.due_on ?? "미정"}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
