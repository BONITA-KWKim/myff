import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";

const STATUSES = [
  ["candidate", "후보"],
  ["learning", "학습 중"],
  ["graduated", "졸업"],
] as const;
const CARD_TYPES = { picture: "그림", listening: "듣기", cloze: "빈칸" };
const PAGE = 100;

export default function Words() {
  const [status, setStatus] = useState<Schemas["WordOut"]["status"]>("candidate");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState("");

  const words = useInfiniteQuery({
    queryKey: ["words", status, q],
    queryFn: ({ pageParam }) =>
      api<Schemas["WordOut"][]>(
        `/words?${new URLSearchParams({ status, q, offset: String(pageParam), limit: String(PAGE) })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  });
  const list = words.data?.pages.flat() ?? [];

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">단어장</h1>
      <AddWords />

      <div className="grid grid-cols-3 gap-2">
        {STATUSES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`btn ${status === value ? "btn-primary" : ""}`}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <form
        role="search"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(String(new FormData(e.currentTarget).get("q")).trim());
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          단어 검색
          <input className="field" type="search" name="q" autoCapitalize="none" />
        </label>
        <button className="btn">찾기</button>
      </form>

      {words.isPending && <p role="status">불러오는 중…</p>}
      {words.isError && (
        <p role="alert" className="text-wrong">
          {words.error.message}
        </p>
      )}
      {words.isSuccess && list.length === 0 && <p className="text-muted">단어가 없습니다.</p>}

      <ul className="flex flex-col gap-2">
        {list.map((word) => (
          <li key={word.id} className="sheet p-3!">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium break-words">{word.lemma}</p>
                {word.freq_rank !== null && (
                  <p className="text-sm text-muted">빈도 {word.freq_rank.toLocaleString()}위</p>
                )}
              </div>
              {word.status === "candidate" ? (
                <Link className="btn shrink-0" to={`/cards/new?word=${encodeURIComponent(word.lemma)}`}>
                  카드 만들기
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn shrink-0"
                  aria-expanded={openId === word.id}
                  aria-label={`${word.lemma} 카드 보기`}
                  onClick={() => setOpenId(openId === word.id ? "" : word.id)}
                >
                  카드 보기
                </button>
              )}
            </div>
            {openId === word.id && <WordCards wordId={word.id} />}
          </li>
        ))}
      </ul>

      {words.hasNextPage && (
        <button
          type="button"
          className="btn"
          disabled={words.isFetchingNextPage}
          onClick={() => words.fetchNextPage()}
        >
          {words.isFetchingNextPage ? "불러오는 중…" : "더 보기"}
        </button>
      )}

      <p className="text-xs text-muted">단어 빈도 자료: wordfreq (CC BY-SA 4.0)</p>
    </div>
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
    <ul className="mt-2 border-t border-line">
      {cards.data.map((card) => (
        <li key={card.id}>
          <Link className="flex min-h-11 flex-wrap items-center gap-x-3 underline" to={`/cards/${card.id}`}>
            <span>{CARD_TYPES[card.type]} 카드</span>
            <span>레벨 {card.level}</span>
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

function AddWords() {
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) =>
      api<Schemas["WordOut"] | Schemas["ImportOut"]>(path, { method: "POST", body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["words"] }),
  });

  function submit(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const form = e.currentTarget;
    add.mutate(
      { path, body: Object.fromEntries(new FormData(form)) },
      { onSuccess: () => form.reset() },
    );
  }

  return (
    <details className="sheet">
      <summary className="min-h-11 cursor-pointer content-center font-medium">단어 넣기</summary>
      <div className="mt-3 flex flex-col gap-5">
        <form className="flex items-end gap-2" onSubmit={(e) => submit(e, "/words")}>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            단어 하나
            <input className="field" name="lemma" required maxLength={100} autoCapitalize="none" />
          </label>
          <button className="btn" disabled={add.isPending}>
            넣기
          </button>
        </form>

        <form className="flex flex-col gap-2" onSubmit={(e) => submit(e, "/words/import")}>
          <label className="flex flex-col gap-1.5">
            글에서 단어 뽑기
            <textarea className="field" name="text" rows={4} required maxLength={100000} />
          </label>
          <button className="btn self-start" disabled={add.isPending}>
            글에서 넣기
          </button>
        </form>

        <div role="group" aria-label="많이 쓰는 단어 넣기" className="flex flex-col gap-2">
          <p>많이 쓰는 단어 넣기</p>
          <div className="flex flex-wrap gap-2">
            {[500, 1000, 2000].map((n) => (
              <button
                key={n}
                type="button"
                className="btn"
                disabled={add.isPending}
                onClick={() => add.mutate({ path: "/words/import", body: { top_n: n } })}
              >
                상위 {n.toLocaleString()}개
              </button>
            ))}
          </div>
        </div>

        <p role="status" className={`min-h-6 ${add.isError ? "text-wrong" : ""}`}>
          {add.isPending && "넣는 중…"}
          {add.isError && add.error.message}
          {add.isSuccess &&
            ("added" in add.data
              ? `새 단어 ${add.data.added.toLocaleString()}개를 넣었습니다.`
              : `‘${add.data.lemma}’ 단어를 넣었습니다.`)}
        </p>
      </div>
    </details>
  );
}
