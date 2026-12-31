import { useMutation } from "@tanstack/react-query";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { api, type Schemas } from "../api/client";
import { CardEditor } from "../pages/CardEdit";
import { answerOf, question, shownSides } from "../sides";
import { ifCorrect, INTERVALS, type Round, TYPING_KEY } from "../study";
import { compare, typedAnswer } from "../typing";
import AudioButton, { play } from "./AudioButton";
import CardFace, { useLanguage } from "./CardFace";

const FACE =
  "col-start-1 row-start-1 flex min-h-[360px] min-w-0 flex-col items-center overflow-hidden rounded-lg border border-line bg-sheet text-center wrap-anywhere shadow-[0_2px_0_var(--color-line),0_7px_0_-3px_var(--color-mist),0_8px_0_-3px_var(--color-sage-light)] backface-hidden";
const CONTENT = "flex w-full flex-1 flex-col items-center justify-center gap-4 p-5";
const LINK = "min-h-11 cursor-pointer underline underline-offset-4";

type Props = {
  card: Schemas["CardOut"];
  round: Round;
  undo: ReactNode; // 앞 카드의 답을 되돌리는 버튼
  undoing: boolean;
  onAnswered: (result: Schemas["ReviewOut"], answer: Schemas["ReviewIn"]) => void;
  onRemoved: () => void;
};

export default function ReviewCard({ card, round, undo, undoing, onAnswered, onRemoved }: Props) {
  const total = round.cards.length;
  const [back, setBack] = useState(false); // 지금 보이는 면
  const [revealed, setRevealed] = useState(false); // 정답을 한 번이라도 봤는지
  const [showKo, setShowKo] = useState(false);
  const [usedKorean, setUsedKorean] = useState(false);
  const played = useRef(false);

  // 같은 답을 다시 보낼 때는 variables를 그대로 써서 id가 바뀌지 않는다.
  const send = useMutation({
    mutationFn: (body: Schemas["ReviewIn"]) =>
      api<Schemas["ReviewOut"]>("/reviews", { method: "POST", body }),
    retry: 2,
    networkMode: "always", // 연결이 끊겨도 멈춰 있지 않고 다시 보내기 버튼을 보여 준다.
    onSuccess: onAnswered,
  });
  const answer = (correct: boolean) =>
    send.mutate({
      id: crypto.randomUUID(),
      card_id: card.id,
      correct,
      used_korean: usedKorean,
    });

  const sides = shownSides(card);
  const listening = sides.front.includes("audio");
  // 한국어 뜻이 카드에 놓여 있으면 따로 볼 필요가 없다.
  const korean = !!card.meaning_ko && ![...sides.front, ...sides.back].includes("meaning");

  // 설정에서 켜면 단어를 묻는 카드에 답을 써 볼 칸을 둔다. 채점은 그대로 직접 한다.
  const lang = useLanguage();
  const [typing] = useState(() => localStorage.getItem(TYPING_KEY) === "1");
  const expected = typing ? typedAnswer(sides, card, lang) : "";
  const [typed, setTyped] = useState("");

  const [editing, setEditing] = useState(false);

  const flip = () => {
    setBack(!back);
    setRevealed(true);
  };
  // 새로 보이는 면을 화면 낭독기가 읽도록 초점을 옮긴다. 뒤집을 때는 화면이 움직이지 않게 한다.
  const frontRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const front = (!revealed && inputRef.current) || frontRef.current;
    (back ? backRef.current : front)?.focus({ preventScroll: revealed });
  }, [back, revealed]);

  // "정답 보기"를 두 번 눌러 바로 답이 보내지지 않게 잠깐 막는다.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(timer);
  }, [revealed]);

  useEffect(() => {
    if (!listening || played.current) return;
    played.current = true;
    play(card.word_audio_url!);
  }, [listening, card.word_audio_url]);

  const koreanHelp = (
    <>
      {korean && !showKo && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setShowKo(true);
            if (!revealed) setUsedKorean(true);
          }}
        >
          한국어 보기
        </button>
      )}
      <div role="status">
        {showKo && (
          <p lang="ko" className="text-lg">
            {card.meaning_ko}
          </p>
        )}
        {usedKorean && (
          <p className="text-sm text-muted">
            앞면에서 한국어를 봐서, 맞혀도 다음 칸으로 가지 않습니다.
          </p>
        )}
      </div>
    </>
  );

  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-5 pb-24">
      <div className="flex flex-col gap-1.5">
        <p className="flex justify-between text-[15px] text-muted">
          <span className="font-bold text-ink">{round.repeat ? "다시 보기" : "오늘의 카드"}</span>
          {total}장 중 {round.at + 1}번째
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-jade transition-[width] motion-reduce:transition-none"
            style={{ width: `${(round.at / total) * 100}%` }}
          />
        </div>
      </div>

      {/* 도는 중에는 카드가 얇아져 눌리지 않으므로, 돌지 않는 바깥 상자에서 누름을 받는다. */}
      <div
        className="cursor-pointer perspective-[1400px]"
        onClick={(e) => {
          const onControl = (e.target as Element).closest("button, a, input");
          // 글자를 고르는 중에는 뒤집지 않는다.
          if (!onControl && !getSelection()?.toString()) flip();
        }}
      >
        {/* 두 면을 같은 자리에 겹쳐 두어, 뒤집어도 크기와 버튼 자리가 그대로다. */}
        <div
          className={`grid transition-transform duration-[380ms] transform-3d motion-reduce:transition-none ${back ? "rotate-y-180" : ""}`}
        >
          <section ref={frontRef} tabIndex={-1} inert={back} aria-label="앞면" className={FACE}>
            <h2 className="self-stretch border-b-2 border-on-accent-muted py-3 text-[15px] text-muted">
              {question(sides)}
            </h2>
            <div className={CONTENT}>
              <CardFace parts={sides.front} card={card} />
              {!sides.front.length && (
                <p>
                  앞면에 보여 줄 내용이 없습니다.{" "}
                  <button type="button" className={LINK} onClick={() => setEditing(true)}>
                    카드 고치기
                  </button>
                </p>
              )}
              {expected && (
                <form
                  className="w-full max-w-80"
                  onSubmit={(e) => {
                    e.preventDefault();
                    flip();
                  }}
                >
                  <input
                    ref={inputRef}
                    className="field text-center font-word"
                    lang={lang}
                    aria-label={`${question(sides)} 답 쓰기`}
                    placeholder="써 보기"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={typed}
                    readOnly={revealed}
                    onChange={(e) => setTyped(e.target.value)}
                  />
                </form>
              )}
              {koreanHelp}
            </div>
            <TurnButton label="뒷면 보기" onClick={flip} />
          </section>

          {/* 정답을 보기 전에는 자리만 차지하고 내용은 숨긴다. */}
          <section
            ref={backRef}
            tabIndex={-1}
            inert={!back}
            aria-label="뒷면"
            className={`${FACE} rotate-y-180 ${revealed ? "" : "invisible"}`}
          >
            <h2 className="self-stretch border-b-2 border-on-accent-muted bg-soft py-3 text-[15px] font-bold">
              정답
            </h2>
            <div className={CONTENT}>
              {expected && typed.trim() && <Typed typed={typed} answer={expected} />}
              <CardFace parts={sides.back} card={card} marked={answerOf(sides, card)} />
              <AudioButton url={card.sentence_audio_url} label="문장" />
              {koreanHelp}
            </div>
            <TurnButton label="앞면 보기" onClick={flip} />
          </section>
        </div>
      </div>

      <LevelPath level={card.level} />
      <div className="flex flex-wrap items-center justify-center gap-x-5 text-center">
        <p className="min-h-11 content-center">
          {revealed ? ifCorrect(card.level, usedKorean) : `지금 ${card.level}칸에 있는 카드예요.`}
        </p>
        {/* 답을 보내는 중에 되돌리면 어느 답인지 헷갈리므로 숨긴다. */}
        {send.isIdle && undo}
        {send.isIdle && revealed && (
          <button type="button" className={LINK} onClick={() => setEditing(true)}>
            카드 고치기
          </button>
        )}
      </div>
      {editing && (
        <EditDialog id={card.id} onClose={() => setEditing(false)} onRemoved={onRemoved} />
      )}

      {/* 엄지가 닿는 메뉴 바로 위에 고정해 버튼 자리가 바뀌지 않게 한다. */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] border-t border-line bg-paper p-3 sm:bottom-0">
        <div className="mx-auto flex max-w-[520px] flex-col gap-2">
          {send.isError && (
            <p role="alert" className="text-sm text-wrong">
              답을 보내지 못했습니다. {send.error.message}
            </p>
          )}
          {send.isPending && (
            <p role="status" className="text-sm text-muted">
              보내는 중…
            </p>
          )}
          {!revealed ? (
            <button
              type="button"
              className="btn btn-primary h-14 text-lg"
              onClick={flip}
            >
              정답 보기
            </button>
          ) : send.isError ? (
            <button
              type="button"
              className="btn btn-primary h-14 text-lg"
              onClick={() => send.mutate(send.variables)}
            >
              다시 보내기
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className="btn h-14 border-2 border-wrong text-lg font-bold text-wrong"
                disabled={!ready || !send.isIdle || undoing}
                onClick={() => answer(false)}
              >
                틀림
              </button>
              <button
                type="button"
                className="btn h-14 border-correct bg-correct text-lg font-bold text-white"
                disabled={!ready || !send.isIdle || undoing}
                onClick={() => answer(true)}
              >
                맞음
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 쓴 답과 정답을 한 줄에 겹쳐 보여 준다. 색을 못 알아봐도 줄 모양으로 구분된다. */
function Typed({ typed, answer }: { typed: string; answer: string }) {
  const pieces = compare(typed, answer);
  const right = pieces.every(({ kind }) => kind === "same");
  return (
    <div>
      <p lang={useLanguage()} className="font-word text-2xl font-bold">
        {pieces.map(({ text, kind }, i) =>
          kind === "same" ? (
            text
          ) : kind === "extra" ? (
            <del key={i} className="text-wrong">
              {text}
            </del>
          ) : (
            <ins key={i} className="text-jade underline-offset-4">
              {text}
            </ins>
          ),
        )}
      </p>
      <p className="text-sm text-muted">
        {right ? "정확히 썼어요." : "내가 쓴 답이에요. 밑줄은 빠진 글자예요."}
      </p>
    </div>
  );
}

/** 화면을 옮기지 않고 고친다. 보던 자리와 쓴 답이 그대로 남는다. */
function EditDialog({
  id,
  onClose,
  onRemoved,
}: {
  id: string;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="edit-title"
      className="m-auto w-[min(40rem,calc(100%-2rem))] rounded-lg border border-line bg-sheet p-5 text-ink backdrop:bg-ink/40"
      onClose={onClose}
    >
      <form method="dialog" className="mb-4 flex items-center justify-between">
        <h2 id="edit-title" className="text-xl font-bold">
          카드 고치기
        </h2>
        <button className="btn">닫기</button>
      </form>
      <CardEditor id={id} onSaved={onClose} onRemoved={onRemoved} />
    </dialog>
  );
}

function TurnButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="mb-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 px-3.5 text-sm text-muted"
      onClick={onClick}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4 fill-none stroke-current stroke-[1.6]"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2.5 6.5A5.6 5.6 0 0 1 13 5.2M13.5 9.5A5.6 5.6 0 0 1 3 10.8M13.4 2.2v3.2h-3.2M2.6 13.8v-3.2h3.2" />
      </svg>
      {label}
    </button>
  );
}

/** 1~7칸 가운데 이 카드가 있는 자리. 간격이 길어지는 만큼 선도 길어진다. */
function LevelPath({ level }: { level: number }) {
  return (
    <div role="img" aria-label={`7칸 가운데 ${level}칸`} className="flex items-center">
      {INTERVALS.map((_, i) => {
        const step = i + 1;
        const passed = step < level;
        return (
          <Fragment key={step}>
            {i > 0 && (
              <span
                className={`h-[3px] ${step <= level ? "bg-correct" : "bg-soft"}`}
                style={{ flexGrow: i }}
              />
            )}
            <span
              className={`grid shrink-0 place-items-center rounded-full ${
                step === level
                  ? "size-10 bg-accent text-lg font-bold text-on-accent"
                  : `size-[30px] text-sm ${passed ? "bg-correct text-white" : "bg-soft text-muted"}`
              }`}
            >
              {step}
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}
