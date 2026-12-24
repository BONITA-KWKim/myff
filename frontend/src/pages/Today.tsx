import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";
import ReviewCard from "../components/ReviewCard";
import { nextQueue, refreshed } from "../study";

const TYPE_NAME = { picture: "그림", listening: "듣기", cloze: "빈칸 문장" } as const;

export default function Today() {
  // 학습 중인 줄은 여기에 따로 둬서 ["today"]가 새로 불려도 바뀌지 않는다.
  const [queue, setQueue] = useState<Schemas["CardOut"][] | null>(null);
  const [turn, setTurn] = useState(0);
  const today = useQuery({
    queryKey: ["today"],
    queryFn: () => api<Schemas["TodayOut"]>("/today"),
    refetchOnMount: "always",
    refetchOnWindowFocus: "always", // 홈 화면 앱은 다음 날까지 켜져 있기도 하다.
  });
  const card = queue?.[0];

  function body() {
    if (queue && card && today.data) {
      const { date } = today.data;
      return (
        <ReviewCard
          key={turn} // 같은 카드가 다시 나와도 앞면부터 시작한다.
          card={refreshed(card, today.data)}
          remaining={queue.length}
          onAnswered={(result) => {
            const next = nextQueue(queue, result, date);
            setTurn(turn + 1);
            if (next.length) return setQueue(next);
            setQueue(null);
            today.refetch();
          }}
        />
      );
    }
    if (today.isFetching) return <p role="status">불러오는 중…</p>;
    if (today.isError) {
      return (
        <>
          <p role="alert">{today.error.message}</p>
          <button type="button" className="btn" onClick={() => today.refetch()}>
            다시 불러오기
          </button>
        </>
      );
    }
    if (!today.data) return null;

    const { reviews, new_cards, overdue_count, rework_count } = today.data;
    if (!reviews.length && !new_cards.length) return <Done reworkCount={rework_count} />;
    return (
      <>
        <dl className="sheet grid grid-cols-2 text-center">
          <div>
            <dt className="text-muted">복습 카드</dt>
            <dd className="text-4xl font-bold">{reviews.length}</dd>
          </div>
          <div>
            <dt className="text-muted">새 카드</dt>
            <dd className="text-4xl font-bold">{new_cards.length}</dd>
          </div>
        </dl>
        {overdue_count > 0 && (
          <p className="text-sm text-muted">
            밀린 복습 {overdue_count}장을 끝낼 때까지 새 카드는 쉽니다.
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary h-14 text-lg"
          onClick={() => setQueue([...reviews, ...new_cards])}
        >
          학습 시작
        </button>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">오늘의 학습</h1>
      {body()}
    </div>
  );
}

function Done({ reworkCount }: { reworkCount: number }) {
  const rework = useQuery({
    queryKey: ["cards", "rework"],
    queryFn: () => api<Schemas["CardOut"][]>("/cards?status=rework"),
    enabled: reworkCount > 0,
  });

  return (
    <>
      <p role="status" className="sheet text-center text-xl font-bold">
        오늘 학습을 모두 끝냈습니다.
      </p>
      {reworkCount > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">고칠 카드 {reworkCount}장</h2>
          {rework.isPending && <p role="status">불러오는 중…</p>}
          {rework.isError && <p role="alert">{rework.error.message}</p>}
          <ul className="flex flex-col gap-2">
            {rework.data?.map((card) => (
              <li key={card.id}>
                <Link to={`/cards/${card.id}`} className="btn w-full">
                  {card.word} · {TYPE_NAME[card.type]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Link to="/cards/new" className="btn btn-primary">
        새 카드 만들기
      </Link>
    </>
  );
}
