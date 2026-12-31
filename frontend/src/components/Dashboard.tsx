import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";
import { sidesName } from "../sides";
import { INTERVALS } from "../study";

const ACTION =
  "inline-flex h-14 w-full cursor-pointer items-center justify-center rounded-[10px] bg-mist px-7 text-lg font-bold text-ink sm:w-auto";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** date(YYYY-MM-DD)에서 offset일 떨어진 날. 정오로 읽어 시간대 때문에 날이 밀리지 않게 한다. */
function dayFrom(date: string, offset: number) {
  const day = new Date(`${date}T12:00:00`);
  day.setDate(day.getDate() + offset);
  return day;
}
const dayName = (day: Date) => `${day.getMonth() + 1}월 ${day.getDate()}일`;

type Props = {
  today: Schemas["TodayOut"];
  stats: UseQueryResult<Schemas["StatsOut"]>;
  onStart: () => void;
  undo?: ReactNode;
};

export default function Dashboard({ today, stats, onStart, undo }: Props) {
  const data = stats.data;
  const { date, reviews, new_cards, overdue_count, rework_count } = today;
  const n = reviews.length + new_cards.length;
  const boxed = data ? sum(data.levels) : 0;
  const empty = !!data && boxed + data.graduated_words + rework_count === 0;
  const summary =
    data && `상자에 카드 ${boxed}장이 있고, ${data.graduated_words}개 단어를 졸업했어요.`;

  return (
    <div>
      <section className="band -mt-5 pt-7 pb-8">
        {n === 0 && stats.isPending ? (
          <p role="status">불러오는 중…</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-[30px] leading-tight font-bold tracking-tight sm:text-[34px]">
                {n > 0
                  ? `오늘은 ${n}장이에요`
                  : empty
                    ? "카드 상자가 비어 있어요"
                    : "오늘 학습을 모두 끝냈습니다."}
              </h1>
              <p className="text-[15px] text-on-accent-muted">
                {n > 0 && `복습 ${reviews.length}장, 새 카드 ${new_cards.length}장이에요. `}
                {empty ? "첫 카드를 만들면 여기에 쌓이기 시작해요." : summary}
              </p>
              {overdue_count > 0 && (
                <p className="text-[15px] text-on-accent-muted">
                  밀린 복습 {overdue_count}장을 끝낼 때까지 새 카드는 쉽니다.
                </p>
              )}
            </div>
            {n > 0 ? (
              <button type="button" className={ACTION} onClick={onStart}>
                학습 시작
              </button>
            ) : (
              <Link to="/cards/new" className={ACTION}>
                {empty ? "첫 카드 만들기" : "새 카드 만들기"}
              </Link>
            )}
          </div>
        )}
        <CardBox levels={data?.levels} today={today} />
      </section>

      <div className="grid gap-11 pt-9 sm:grid-cols-2 sm:gap-x-10">
        {undo && <div className="col-span-full">{undo}</div>}
        {rework_count > 0 && <Rework count={rework_count} />}
        {data ? (
          <>
            <Upcoming date={date} counts={[n, ...data.upcoming]} />
            <History date={date} history={data.history} />
            <Accuracy levels={data.accuracy} />
          </>
        ) : (
          stats.isError && (
            <div className="col-span-full flex flex-col items-start gap-3">
              <p role="alert">{stats.error.message}</p>
              <button type="button" className="btn" onClick={() => stats.refetch()}>
                다시 불러오기
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

/** 1~7칸의 카드 상자. levels가 아직 없으면 같은 크기의 빈 칸만 보인다. */
function CardBox({ levels, today }: { levels?: number[]; today: Schemas["TodayOut"] }) {
  const max = Math.max(1, ...(levels ?? []));
  return (
    <>
      <ol className="mt-7 grid grid-cols-7 gap-[3px] sm:gap-1">
        {INTERVALS.map((days, i) => {
          const level = i + 1;
          const count = levels?.[i] ?? 0;
          // 새 카드는 1칸에 있다.
          const dueToday =
            today.reviews.filter((card) => card.level === level).length +
            (level === 1 ? today.new_cards.length : 0);
          const due = Math.min(count, dueToday);
          const parts = [
            [due, "text-mist"],
            [count - due, "text-jade"],
          ] as const;
          return (
            <li key={level} className="group text-center">
              <span className="sr-only">
                {levels ? `${level}칸, 카드 ${count}장, 오늘 볼 카드 ${due}장` : `${level}칸`}
              </span>
              <div
                aria-hidden
                className="flex h-(--h) flex-col justify-end rounded-[3px] bg-slot px-[3px] pb-[3px] [--h:170px] group-first:rounded-bl-xl group-last:rounded-br-xl sm:px-[5px] sm:pb-[5px] sm:[--h:210px]"
              >
                <div className={`mb-1 text-xl ${count ? "font-bold" : "text-on-accent-muted"}`}>
                  {levels && count}
                </div>
                {parts.map(
                  ([size, color]) =>
                    size > 0 && (
                      <div
                        key={color}
                        className={`bg-[repeating-linear-gradient(transparent_0_2px,currentColor_2px_8px)] ${color}`}
                        // 한 장에 8px. 카드가 많으면 가장 많은 칸이 꽉 차는 비율로 줄인다.
                        style={{
                          height: `max(8px, min(${size * 8}px, ${size / max} * (var(--h) - 48px)))`,
                        }}
                      />
                    ),
                )}
              </div>
              <div aria-hidden className="pt-2 leading-snug">
                <b className="block text-sm sm:text-[15px]">{level}칸</b>
                <span className="text-[13px] text-on-accent-muted">
                  {days ? `${days}일` : "오늘"}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-on-accent-muted">
        <span className="flex items-center gap-2">
          <i className="h-1.5 w-4 rounded-sm bg-mist" />
          오늘 볼 카드
        </span>
        <span className="flex items-center gap-2">
          <i className="h-1.5 w-4 rounded-sm bg-jade" />
          기다리는 카드
        </span>
      </p>
    </>
  );
}

/** counts[0]은 오늘, 그 뒤는 하루씩 다음 날이다. */
function Upcoming({ date, counts }: { date: string; counts: number[] }) {
  const max = Math.max(1, ...counts);
  const peak = Math.max(...counts.slice(1));
  const peakAt = counts.indexOf(peak, 1);
  return (
    <section className="min-w-0">
      <h2 className="text-xl font-bold">앞으로 2주</h2>
      <p className="text-[15px] text-muted">
        {peak > 0
          ? `내일부터 가장 많은 날은 ${dayName(dayFrom(date, peakAt))}, ${peak}장이에요.`
          : counts[0]
            ? "내일부터 정해진 복습은 아직 없어요."
            : "카드가 생기면 날마다 볼 양이 여기에 나옵니다."}
      </p>
      <ul className="mt-4 flex h-[150px] gap-0.5 border-b border-line">
        {counts.map((count, i) => {
          const text = `${dayName(dayFrom(date, i))} ${count}장`;
          return (
            <li
              key={i}
              title={text}
              className={`flex min-w-0 flex-1 flex-col items-center justify-end text-[13px] ${i ? "text-muted" : "font-bold"}`}
            >
              <span className="sr-only">{text}</span>
              {count > 0 && (i === 0 || i === peakAt) && <span aria-hidden>{count}</span>}
              <i
                className={`w-full max-w-5 rounded-t ${i ? "bg-sage" : "bg-accent"}`}
                style={{ height: `${(count / max) * 82}%` }}
              />
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="mt-1 flex gap-0.5 text-[13px] whitespace-nowrap text-muted">
        {counts.map((_, i) => (
          <span key={i} className="flex min-w-0 flex-1 justify-center">
            {i === 0 ? "오늘" : i % 3 === 0 && `${dayFrom(date, i).getDate()}일`}
          </span>
        ))}
      </div>
    </section>
  );
}

const HEAT = ["bg-soft", "bg-sage-light", "bg-sage", "bg-jade", "bg-accent"];

/** history의 마지막 값이 오늘이다. */
function History({ date, history }: { date: string; history: number[] }) {
  const days = history.filter(Boolean).length;
  return (
    <section className="min-w-0">
      <h2 className="text-xl font-bold">학습 기록</h2>
      <p className="text-[15px] text-muted">
        {days
          ? `최근 12주 동안 ${days}일 공부했어요. 모든 언어를 합친 기록이에요.`
          : "공부한 날이 한 칸씩 채워집니다."}
      </p>
      <div
        role="img"
        aria-label={`최근 12주 학습 기록, 공부한 날 ${days}일`}
        className="mt-4 grid auto-cols-fr grid-flow-col grid-rows-[repeat(7,auto)] gap-[3px]"
      >
        {history.map((count, i) => (
          <i
            key={i}
            title={`${dayName(dayFrom(date, i - history.length + 1))} ${count}장`}
            // 0장, 1~7장, 8~15장, 16~23장, 24장부터
            className={`aspect-square rounded-[3px] ${HEAT[count && Math.min(4, Math.floor(count / 8) + 1)]}`}
          />
        ))}
      </div>
      <div aria-hidden className="mt-2 flex items-center justify-end gap-1 text-[13px] text-muted">
        적게
        {HEAT.map((color) => (
          <i key={color} className={`size-3 rounded-[3px] ${color}`} />
        ))}
        많이
      </div>
    </section>
  );
}

/** 2~7칸에서 다시 본 카드를 맞힌 비율. 한국어를 먼저 본 답은 맞고 틀림에 넣지 않는다. */
function Accuracy({ levels }: { levels: Schemas["LevelAccuracy"][] }) {
  const correct = sum(levels.map((l) => l.correct));
  const total = correct + sum(levels.map((l) => l.wrong));
  const korean = sum(levels.map((l) => l.korean));
  const percent = (part: number, whole: number) => Math.round((part / whole) * 100);
  return (
    <section className="col-span-full min-w-0">
      <h2 className="text-xl font-bold">정답률</h2>
      <p className="text-[15px] text-muted">
        {total
          ? `최근 30일 동안 쉬었다 다시 본 카드의 ${percent(correct, total)}%를 맞혔어요.`
          : "2칸부터 다시 본 카드가 생기면 얼마나 기억하는지 보여 드려요."}
        {total > 0 && korean > 0 && ` 한국어를 먼저 보고 맞힌 ${korean}번은 뺐어요.`}
      </p>
      {total > 0 && (
        <ul className="mt-4 flex flex-col gap-2 tabular-nums">
          {levels.map((l) => {
            const answered = l.correct + l.wrong;
            const rate = answered ? percent(l.correct, answered) : 0;
            return (
              <li
                key={l.level}
                // 줄마다 칸 너비를 같게 두어 세로로 맞춘다.
                className="grid grid-cols-[5.5rem_1fr_8.5rem] items-center gap-x-3 text-[15px] whitespace-nowrap"
              >
                <span>
                  <b>{l.level}칸</b>{" "}
                  <span className="text-[13px] text-muted">{INTERVALS[l.level - 1]}일 뒤</span>
                </span>
                <div aria-hidden className="h-2 overflow-hidden rounded-full bg-soft">
                  <div className="h-full bg-jade" style={{ width: `${rate}%` }} />
                </div>
                <span className="text-right">
                  {answered > 0 && <b>{rate}%</b>}{" "}
                  <span className="text-[13px] text-muted">
                    {answered ? `${answered}번 중 ${l.correct}번` : "아직 없음"}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Rework({ count }: { count: number }) {
  const rework = useQuery({
    queryKey: ["cards", "rework"],
    queryFn: () => api<Schemas["CardOut"][]>("/cards?status=rework"),
  });
  return (
    <section className="col-span-full flex flex-col gap-2">
      <h2 className="text-xl font-bold">고칠 카드 {count}장</h2>
      {rework.isPending && <p role="status">불러오는 중…</p>}
      {rework.isError && <p role="alert">{rework.error.message}</p>}
      <ul className="flex flex-col gap-2">
        {rework.data?.map((card) => (
          <li key={card.id}>
            <Link to={`/cards/${card.id}`} className="btn w-full">
              {card.word} · {sidesName({ front: card.front_parts, back: card.back_parts })}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
