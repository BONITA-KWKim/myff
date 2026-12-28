import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Schemas } from "../api/client";
import Dashboard from "../components/Dashboard";
import ReviewCard from "../components/ReviewCard";
import { nextQueue, refreshed } from "../study";

export default function Today() {
  // 학습 중인 줄은 여기에 따로 둬서 ["today"]가 새로 불려도 바뀌지 않는다.
  const [queue, setQueue] = useState<Schemas["CardOut"][] | null>(null);
  const [total, setTotal] = useState(0); // 학습을 시작할 때의 카드 수
  const [turn, setTurn] = useState(0);
  const queryClient = useQueryClient();
  const today = useQuery({
    queryKey: ["today"],
    queryFn: () => api<Schemas["TodayOut"]>("/today"),
    gcTime: 0, // 화면을 나갔다 오면 이미 답한 카드가 보이지 않게 처음부터 부른다.
    refetchOnWindowFocus: "always", // 홈 화면 앱은 다음 날까지 켜져 있기도 하다.
  });
  const card = queue?.[0];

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
  if (!queue || !card) {
    return (
      <Dashboard
        today={today.data}
        onStart={() => {
          setTotal(reviews.length + new_cards.length);
          setQueue([...reviews, ...new_cards]);
        }}
      />
    );
  }
  return (
    <>
      <h1 className="sr-only">오늘의 학습</h1>
      <ReviewCard
        key={turn} // 같은 카드가 다시 나와도 앞면부터 시작한다.
        card={refreshed(card, today.data)}
        remaining={queue.length}
        total={total}
        onAnswered={(result) => {
          const next = nextQueue(queue, result, date);
          setTurn(turn + 1);
          if (next.length) return setQueue(next);
          setQueue(null);
          queryClient.resetQueries({ queryKey: ["today"] });
          queryClient.invalidateQueries({ queryKey: ["courses"] }); // 메뉴의 언어별 카드 수
        }}
      />
    </>
  );
}
