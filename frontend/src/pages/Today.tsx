import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Schemas } from "../api/client";
import Dashboard from "../components/Dashboard";
import ReviewCard from "../components/ReviewCard";
import RoundEnd from "../components/RoundEnd";
import { answered, newRound, refreshed, type Round, withoutCurrent } from "../study";

/** 방금 한 답과 답하기 전의 학습 순서 */
type Last = { id: string; correct: boolean; round: Round };

export default function Today() {
  // 학습 중인 줄은 여기에 따로 둬서 ["today"]가 새로 불려도 바뀌지 않는다.
  const [round, setRound] = useState<Round | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const queryClient = useQueryClient();
  const today = useQuery({
    queryKey: ["today"],
    queryFn: () => api<Schemas["TodayOut"]>("/today"),
    gcTime: 0, // 화면을 나갔다 오면 이미 답한 카드가 보이지 않게 처음부터 부른다.
    refetchOnWindowFocus: "always", // 홈 화면 앱은 다음 날까지 켜져 있기도 하다.
  });
  // 카드 상자와 기록. ["today"]를 기다리지 않고 함께 부른다.
  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: () => api<Schemas["StatsOut"]>("/stats"),
  });

  const finish = () => {
    setRound(null);
    queryClient.resetQueries({ queryKey: ["today"] });
    queryClient.invalidateQueries({ queryKey: ["stats"] });
  };
  const go = (next: Round) => {
    // 다시 볼 카드가 없으면 물어볼 것도 없으므로 바로 끝낸다.
    if (next.at === next.cards.length && !next.again.length) finish();
    else setRound(next);
  };

  const undo = useMutation({
    mutationFn: ({ id }: Last) => api(`/reviews/${id}`, { method: "DELETE" }),
    networkMode: "always", // 연결이 끊겨도 멈춰 있지 않고 오류를 보여 준다.
    onSuccess: (_, { round }) => {
      setRound(round);
      setLast(null);
      queryClient.invalidateQueries({ queryKey: ["today"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
  const undoLast = last && (
    <div className="flex flex-col items-center">
      <button
        type="button"
        className="min-h-11 cursor-pointer underline underline-offset-4 disabled:opacity-50"
        disabled={undo.isPending}
        onClick={() => undo.mutate(last)}
      >
        방금 ‘{last.correct ? "맞음" : "틀림"}’ 되돌리기
      </button>
      {undo.isError && (
        <p role="alert" className="text-sm text-wrong">
          {undo.error.message}
        </p>
      )}
    </div>
  );

  if (!today.data) {
    if (today.isFetching || !today.error) return <p role="status">불러오는 중…</p>;
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert">{today.error.message}</p>
        <button type="button" className="btn" onClick={() => today.refetch()}>
          다시 불러오기
        </button>
      </div>
    );
  }

  const { date, reviews, new_cards } = today.data;
  if (!round) {
    return (
      <Dashboard
        today={today.data}
        stats={stats}
        undo={undoLast}
        onStart={() => setRound(newRound([...reviews, ...new_cards]))}
      />
    );
  }
  const card = round.cards[round.at];
  if (!card) {
    return (
      <RoundEnd
        round={round}
        undo={undoLast}
        onRepeat={() => setRound(newRound(round.again.map(({ card }) => card), true))}
        onStop={finish}
      />
    );
  }
  return (
    <>
      <h1 className="sr-only">오늘의 학습</h1>
      <ReviewCard
        key={card.id} // 다음 카드는 앞면부터 시작한다.
        card={refreshed(card, today.data)}
        round={round}
        undo={undoLast}
        undoing={undo.isPending}
        onAnswered={(result, { id, correct }) => {
          undo.reset();
          setLast({ id, correct, round });
          go(answered(round, result, correct, date));
        }}
        onRemoved={() => {
          // 되돌리면 뺀 카드가 줄에 다시 나타나므로 그 앞의 답은 되돌리지 않는다.
          setLast(null);
          go(withoutCurrent(round));
        }}
      />
    </>
  );
}
