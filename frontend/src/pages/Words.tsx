import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useSearchParams } from "react-router";
import { api, type Schemas } from "../api/client";
import WordGrid, { SIZES } from "../components/WordGrid";

type WordSet = Schemas["WordSet"];
type Kind = WordSet["source"];
type View = { kind: Kind; set: number; page: number; q: string };

const KINDS = [
  ["frequency", "많이 쓰는 단어", "많이 쓰는 순서대로 60개씩 묶었어요. 세트를 누르면 아래에 단어가 나옵니다."],
  ["text", "글에서 뽑은 단어", "글 하나가 세트 하나예요. 60개가 넘으면 나누어 담습니다."],
  ["manual", "직접 넣은 단어", "하나씩 넣은 단어를 모은 세트예요."],
] as const;
const SET_SIZE = 60; // 서버의 세트 크기
const SHOWN_SETS = 8;
const SIZE_KEY = "words-size";

/** 주소의 1부터 세는 번호를 0부터 세는 자리로 바꾼다. 이상한 값은 첫 자리다. */
function toIndex(value: string | null) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, 10_000) - 1 : 0;
}

function setName({ source, added_at, offset }: WordSet, index: number, long = false) {
  if (source === "frequency") return `${index + 1}세트`;
  const chunk = offset > 0 ? ` ${offset / SET_SIZE + 1}` : "";
  if (source === "manual") return `${long ? "직접 넣은 단어" : "모음"}${chunk}`;
  const day = new Date(added_at ?? "").toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
  return `${day}${long ? "에 넣은 글" : ""}${chunk}`;
}

export default function Words() {
  const [params, setParams] = useSearchParams();
  const [size, setSize] = useState(
    () => SIZES.find((s) => s.name === localStorage.getItem(SIZE_KEY)) ?? SIZES[0],
  );
  const [allSets, setAllSets] = useState(false);
  const [marking, setMarking] = useState(false);
  // 쪽이나 세트를 옮겨도 남도록 여기 둔다. 지금 상태와 다른 것만 담는다.
  const [changes, setChanges] = useState(() => new Map<string, boolean>());
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () => {
      const ids = (known: boolean) => [...changes].filter((c) => c[1] === known).map(([id]) => id);
      return api("/words", { method: "PATCH", body: { known: ids(true), candidate: ids(false) } });
    },
    onSuccess: async () => {
      // 옛 상태가 잠깐 보이지 않게 새로 받은 뒤에 고르기를 끝낸다.
      await queryClient.invalidateQueries({ queryKey: ["words"] });
      stopMarking();
    },
  });

  function stopMarking() {
    setMarking(false);
    setChanges(new Map());
    save.reset();
  }

  function mark(list: Schemas["WordOut"][], known: (shown: boolean) => boolean) {
    if (save.isPending) return;
    setChanges((old) => {
      const next = new Map(old);
      for (const { id, status } of list) {
        if (status !== "candidate" && status !== "known") continue;
        const present = status === "known";
        const value = known(next.get(id) ?? present);
        if (value === present) next.delete(id);
        else next.set(id, value);
      }
      return next;
    });
  }

  const sets = useQuery({
    queryKey: ["words", "sets"],
    queryFn: () => api<WordSet[]>("/words/sets"),
  });
  const data = sets.data ?? [];
  const statuses = data.flatMap((s) => s.statuses);
  const total = statuses.length;
  const started = statuses.filter((s) => s !== "candidate").length;

  const firstKind = KINDS.find(([value]) => data.some((s) => s.source === value)) ?? KINDS[0];
  const [kind, , kindNote] = KINDS.find(([value]) => value === params.get("kind")) ?? firstKind;
  const kindSets = data.filter((s) => s.source === kind);
  const setIndex = Math.max(0, Math.min(toIndex(params.get("set")), kindSets.length - 1));
  const current = kindSets[setIndex];
  const q = params.get("q")?.trim() ?? "";
  const pageCount = Math.ceil((current?.statuses.length ?? 0) / size.count);
  const page = q
    ? toIndex(params.get("page"))
    : Math.max(0, Math.min(toIndex(params.get("page")), pageCount - 1));

  const query: Record<string, string> = q
    ? { q, offset: String(page * size.count), limit: String(size.count) }
    : {
        source: kind,
        ...(current?.added_at && { added_at: current.added_at }),
        offset: String((current?.offset ?? 0) + page * size.count),
        limit: String(Math.min(size.count, (current?.statuses.length ?? 0) - page * size.count)),
      };
  const enabled = !!q || !!current;
  const words = useQuery({
    queryKey: ["words", query],
    queryFn: () => api<Schemas["WordOut"][]>(`/words?${new URLSearchParams(query)}`),
    enabled,
    placeholderData: keepPreviousData,
  });

  /** 보던 자리를 주소에 남겨, 카드를 만들고 돌아와도 그대로 보인다. 기본값은 뺀다. */
  function show(next: Partial<View>) {
    const view = { kind, set: setIndex, page, q, ...next };
    const search = new URLSearchParams();
    if (view.kind !== firstKind[0]) search.set("kind", view.kind);
    if (view.set) search.set("set", String(view.set + 1));
    if (view.page) search.set("page", String(view.page + 1));
    if (view.q) search.set("q", view.q);
    setParams(search, { replace: true });
  }

  const shownSets =
    kind === "frequency" && !allSets
      ? kindSets.slice(0, Math.max(SHOWN_SETS, setIndex + 1))
      : kindSets;
  const learning = current?.statuses.filter((s) => s === "learning").length ?? 0;
  const graduated = current?.statuses.filter((s) => s === "graduated").length ?? 0;
  const known = current?.statuses.filter((s) => s === "known").length ?? 0;
  const lastPage = q
    ? words.isPlaceholderData || (words.data?.length ?? 0) < size.count
    : page >= pageCount - 1;
  const hasPages = q ? page > 0 || !lastPage : pageCount > 1;

  return (
    <div className="flex flex-col gap-5">
      <section className="band -mt-5 pt-7 pb-8">
        <h1 className="text-[30px] leading-tight font-bold tracking-tight sm:text-[34px]">
          {!sets.data
            ? "단어장"
            : total === 0
              ? "단어장이 비어 있어요"
              : `${total.toLocaleString()}개 가운데 ${started.toLocaleString()}개`}
        </h1>
        {sets.isPending && <p role="status">불러오는 중…</p>}
        {sets.isError && <p role="alert">{sets.error.message}</p>}
        {sets.data && (
          <>
            <p className="mt-1 text-[15px] text-on-accent-muted">{kindNote}</p>
            <div className="mt-4 flex flex-wrap gap-x-5">
              {KINDS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="min-h-11 cursor-pointer text-on-accent-muted aria-pressed:font-bold aria-pressed:text-on-accent aria-pressed:shadow-[inset_0_-2px_var(--color-mist)]"
                  aria-pressed={value === kind}
                  onClick={() => show({ kind: value, set: 0, page: 0, q: "" })}
                >
                  {label}
                </button>
              ))}
            </div>
            {kindSets.length === 0 && (
              <p className="mt-4">아직 세트가 없어요. 아래 ‘단어 넣기’를 열어 넣어 주세요.</p>
            )}
            <div
              className={`mt-4 grid gap-2 sm:gap-2.5 ${kind === "frequency" ? "grid-cols-4 sm:grid-cols-8" : "grid-cols-3 sm:grid-cols-5"}`}
            >
              {shownSets.map((set, i) => {
                const done = set.statuses.filter((s) => s !== "candidate").length;
                return (
                  <button
                    key={`${set.added_at}-${set.offset}`}
                    type="button"
                    className="group flex min-h-11 min-w-0 cursor-pointer flex-col rounded-md bg-slot px-1.5 pt-1.5 pb-1 text-left text-[13px] leading-snug aria-pressed:bg-mist aria-pressed:text-ink sm:px-2 sm:pt-2 sm:text-sm"
                    aria-pressed={i === setIndex}
                    aria-label={`${setName(set, i)}, ${set.statuses.length}개 가운데 ${done}개`}
                    onClick={() => show({ set: i, page: 0, q: "" })}
                  >
                    <span className="mb-1.5 grid w-full grid-cols-10 gap-[1.5px]">
                      {set.statuses.map((status, n) => (
                        <span
                          key={n}
                          className={`aspect-square rounded-[1px] ${
                            status === "candidate"
                              ? "bg-on-accent/15 group-aria-pressed:bg-sage-light"
                              : status === "learning"
                                ? "bg-sage group-aria-pressed:bg-jade"
                                : "bg-sheet group-aria-pressed:bg-accent"
                          }`}
                        />
                      ))}
                    </span>
                    <span className="whitespace-nowrap">{setName(set, i)}</span>
                    <span className="text-on-accent-muted tabular-nums group-aria-pressed:text-muted max-sm:hidden">
                      {done}/{set.statuses.length}
                    </span>
                  </button>
                );
              })}
            </div>
            {kind === "frequency" && kindSets.length > SHOWN_SETS && (
              <button
                type="button"
                className="mt-2 min-h-11 cursor-pointer underline underline-offset-4"
                onClick={() => setAllSets(!allSets)}
              >
                {allSets ? "세트 접기" : `세트 ${kindSets.length}개 모두 보기`}
              </button>
            )}
          </>
        )}
      </section>

      {!sets.isPending && <AddWords defaultOpen={sets.isSuccess && total === 0} />}

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {q ? (
            <>
              <h2 className="text-xl font-bold wrap-anywhere">‘{q}’ 찾은 결과</h2>
              <button
                type="button"
                className="min-h-11 cursor-pointer underline underline-offset-4"
                onClick={() => show({ q: "", page: 0 })}
              >
                세트로 돌아가기
              </button>
            </>
          ) : (
            current && (
              <>
                <h2 className="text-xl font-bold">{setName(current, setIndex, true)}</h2>
                <p className="text-[15px] text-muted">
                  {current.statuses.length}개 가운데 학습 중 {learning}개, 졸업 {graduated}개
                  {known > 0 && `, 아는 단어 ${known}개`}
                </p>
              </>
            )
          )}
        </div>
        <div role="group" aria-label="한 화면에" className="flex items-center gap-1 text-[15px] text-muted">
          <span className="mr-2">한 화면에</span>
          {SIZES.map((s) => (
            <button
              key={s.name}
              type="button"
              className={`btn px-3! tabular-nums ${s === size ? "btn-primary" : ""}`}
              aria-pressed={s === size}
              onClick={() => {
                localStorage.setItem(SIZE_KEY, s.name);
                setSize(s);
                show({ page: 0 });
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {/* key: 검색을 그만두면 입력칸도 비운다. */}
      <form
        key={q}
        role="search"
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          show({ q: String(new FormData(e.currentTarget).get("q")).trim(), page: 0 });
        }}
      >
        <input
          className="field min-w-0 flex-[1_1_12rem]"
          type="search"
          name="q"
          aria-label="단어 검색"
          placeholder="단어 검색"
          defaultValue={q}
          autoCapitalize="none"
        />
        <button className="btn">찾기</button>
        {!marking && enabled && !!words.data?.length && (
          <button type="button" className="btn" onClick={() => setMarking(true)}>
            아는 단어 표시하기
          </button>
        )}
      </form>

      {enabled && words.isPending && <p role="status">불러오는 중…</p>}
      {words.isError && (
        <p role="alert" className="text-wrong">
          {words.error.message}
        </p>
      )}
      {enabled && words.data?.length === 0 && <p className="text-muted">단어가 없습니다.</p>}
      {enabled && words.data && (
        <WordGrid
          words={words.data}
          size={size}
          marking={marking ? { changes, toggle: (word) => mark([word], (on) => !on) } : undefined}
        />
      )}

      {enabled && hasPages && (
        <nav aria-label="페이지" className="flex justify-center gap-0.5 sm:gap-1">
          <button
            type="button"
            className={PAGE_BUTTON}
            disabled={page === 0}
            onClick={() => show({ page: page - 1 })}
          >
            이전
          </button>
          {!q &&
            Array.from({ length: pageCount }, (_, i) => (
              <button
                key={i}
                type="button"
                className={PAGE_BUTTON}
                aria-current={i === page ? "page" : undefined}
                onClick={() => show({ page: i })}
              >
                {i + 1}
              </button>
            ))}
          <button
            type="button"
            className={PAGE_BUTTON}
            disabled={lastPage}
            onClick={() => show({ page: page + 1 })}
          >
            다음
          </button>
        </nav>
      )}

      {marking && (
        // RoundEnd처럼 화면 아래(휴대폰에서는 메뉴 위)에 붙여 둔다.
        <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] flex flex-wrap justify-end gap-2 border-t border-line bg-paper py-3 sm:bottom-0">
          <p role="status" className="w-full text-[15px] text-muted">
            {changes.size ? `${changes.size}개를 바꿨어요.` : "아는 단어를 눌러 주세요."}
          </p>
          {save.isError && (
            <p role="alert" className="w-full text-sm text-wrong">
              {save.error.message}
            </p>
          )}
          <button
            type="button"
            className="btn mr-auto"
            disabled={save.isPending || !words.data?.length}
            onClick={() => mark(words.data ?? [], () => true)}
          >
            이 화면 모두 고르기
          </button>
          <button type="button" className="btn" disabled={save.isPending} onClick={stopMarking}>
            취소
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!changes.size || save.isPending}
            onClick={() => save.mutate()}
          >
            저장
          </button>
        </div>
      )}

      <p className="text-xs text-muted">단어 빈도 자료: wordfreq (CC BY-SA 4.0)</p>
    </div>
  );
}

const PAGE_BUTTON =
  "min-h-11 min-w-11 cursor-pointer rounded-md px-2.5 tabular-nums aria-[current=page]:bg-accent aria-[current=page]:font-bold aria-[current=page]:text-on-accent disabled:cursor-default disabled:opacity-40";

function AddWords({ defaultOpen }: { defaultOpen: boolean }) {
  // 단어를 넣고 나서도 접히지 않게 처음 값만 쓴다.
  const [initialOpen] = useState(defaultOpen);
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
    <details className="sheet py-1!" open={initialOpen}>
      <summary className="min-h-11 cursor-pointer content-center font-medium">단어 넣기</summary>
      <div className="mt-3 flex flex-col gap-5 pb-4">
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
