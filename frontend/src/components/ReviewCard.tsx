import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";
import AudioButton, { play } from "./AudioButton";

/** 새로 나타난 내용을 화면 낭독기가 읽고 화면에도 보이도록 초점을 옮긴다. */
const focus = (element: HTMLElement | null) => element?.focus();

type Props = {
  card: Schemas["CardOut"];
  remaining: number;
  onAnswered: (result: Schemas["ReviewOut"]) => void;
};

export default function ReviewCard({ card, remaining, onAnswered }: Props) {
  const [revealed, setRevealed] = useState(false);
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

  // 음성이 없는 듣기 카드는 그림 카드처럼 보여 준다.
  const listening = card.type === "listening" && !!card.word_audio_url;
  const cloze = card.type === "cloze";
  const definitionOnFront = !cloze && !listening && !card.image_url;

  // "정답 보기"를 두 번 눌러 바로 답이 보내지지 않게 잠깐 막는다. 보낸 답은 되돌릴 수 없다.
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

  return (
    <div className="flex flex-col gap-4 pb-24">
      <p className="text-sm text-muted">
        남은 카드 {remaining}장 · 레벨 {card.level}/7
      </p>

      <div className="sheet flex flex-col items-center gap-4 text-center break-words">
        <div ref={focus} tabIndex={-1} className="flex w-full flex-col items-center gap-4">
          <h2 className="text-sm text-muted">
            {cloze ? "빈칸에 들어갈 말은?" : "어떤 단어일까요?"}
          </h2>
          {cloze && <p className="text-2xl font-bold">{card.front}</p>}
          {!listening && card.image_url && (
            <figure>
              <img src={card.image_url} alt="문제 그림" className="max-h-56 rounded-md" />
              {card.image_attribution && (
                <figcaption className="text-xs text-muted">{card.image_attribution}</figcaption>
              )}
            </figure>
          )}
          {definitionOnFront && <p className="text-xl">{card.definition_target}</p>}
          {definitionOnFront && !card.definition_target && (
            <p>
              보여 줄 음성·그림·설명이 없습니다.{" "}
              <Link className="underline" to={`/cards/${card.id}`}>
                카드 고치기
              </Link>
            </p>
          )}
          {listening && <AudioButton url={card.word_audio_url} label="다시" />}
        </div>

        {revealed && (
          <div
            ref={focus}
            tabIndex={-1}
            className="flex w-full scroll-mb-44 flex-col items-center gap-3 border-t border-line pt-4"
          >
            <h2 className="text-sm text-muted">정답</h2>
            <p className={cloze ? "text-2xl font-bold" : "text-4xl font-bold"}>{card.back}</p>
            {cloze && <p className="text-3xl font-bold text-accent">{card.word}</p>}
            {/* 듣기 카드의 단어 음성 버튼은 앞면에 이미 있다. */}
            {!listening && <AudioButton url={card.word_audio_url} label="단어" />}
            <AudioButton url={card.sentence_audio_url} label="문장" />
            {!definitionOnFront && <p className="text-lg">{card.definition_target}</p>}
            {card.personal_note && <p className="text-muted">내 기억: {card.personal_note}</p>}
          </div>
        )}

        {card.meaning_ko && !showKo && (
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
              앞면에서 한국어를 봐서, 맞혀도 레벨이 오르지 않습니다.
            </p>
          )}
        </div>
      </div>

      {/* 엄지가 닿는 메뉴 바로 위에 고정해 버튼 자리가 바뀌지 않게 한다. */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] border-t border-line bg-paper p-3 sm:bottom-0">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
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
              onClick={() => setRevealed(true)}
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
                className="btn h-14 text-lg text-wrong"
                disabled={!ready || !send.isIdle}
                onClick={() => answer(false)}
              >
                틀림
              </button>
              <button
                type="button"
                className="btn h-14 text-lg text-correct"
                disabled={!ready || !send.isIdle}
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
