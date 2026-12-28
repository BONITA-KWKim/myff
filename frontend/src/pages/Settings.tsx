import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { api, type Schemas } from "../api/client";
import { supabase } from "../auth";

type Settings = Schemas["SettingsOut"];

// 서버의 언어 목록과 어긋나면 빌드가 실패한다.
export const LANGUAGES: Record<NonNullable<Settings["language_code"]>, string> = {
  "en-US": "영어(미국)",
  "en-GB": "영어(영국)",
  "es-ES": "스페인어(스페인)",
  "es-US": "스페인어(미국)",
  "fr-FR": "프랑스어",
  "de-DE": "독일어",
  "it-IT": "이탈리아어",
  "pt-BR": "포르투갈어(브라질)",
  "nl-NL": "네덜란드어",
  "pl-PL": "폴란드어",
  "ru-RU": "러시아어",
  "sv-SE": "스웨덴어",
  "tr-TR": "튀르키예어",
  "id-ID": "인도네시아어",
  "ja-JP": "일본어",
  "cmn-CN": "중국어(표준어)",
};
const VOICES: Record<Settings["tts_voice"], string> = {
  Aoede: "Aoede",
  Charon: "Charon",
  Fenrir: "Fenrir",
  Kore: "Kore",
  Leda: "Leda",
  Orus: "Orus",
  Puck: "Puck",
  Zephyr: "Zephyr",
};

export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: object) => api<Settings>("/settings", { method: "PATCH", body }),
    onSuccess: (next) => {
      queryClient.setQueryData(["settings"], next);
      queryClient.invalidateQueries({ queryKey: ["courses"] });
      // 언어를 바꾸면 전 언어의 내용이 잠깐이라도 보이지 않게 비우고 새로 부른다.
      queryClient.resetQueries({
        predicate: ({ queryKey: [name] }) => name !== "settings" && name !== "courses",
      });
    },
  });
}

export default function Settings() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => api<Settings>("/settings"),
  });
  const [languageChanged, setLanguageChanged] = useState(false);
  const save = useSaveSettings();
  const backup = useMutation({
    mutationFn: async () => {
      const data = await api<object>("/export");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
      // sv-SE 날짜 형식이 기기 시간대의 YYYY-MM-DD다.
      link.download = `myff-${new Date().toLocaleDateString("sv-SE")}.json`;
      link.click();
      // 바로 지우면 내려받기가 취소되는 브라우저가 있다.
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
  });

  if (settings.isPending) return <p role="status">불러오는 중…</p>;
  if (settings.isError)
    return (
      <p role="alert" className="text-wrong">
        {settings.error.message}
      </p>
    );
  const current = settings.data;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    save.mutate(
      {
        ...form,
        daily_new_limit: Number(form.daily_new_limit),
        daily_review_limit: Number(form.daily_review_limit),
      },
      {
        onSuccess: (next) => setLanguageChanged(next.language_code !== current.language_code),
      },
    );
  }

  async function logout() {
    await supabase.auth.signOut();
    queryClient.clear();
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">설정</h1>
      {!current.language_code && <p>먼저 학습 언어를 고르고 저장해 주세요.</p>}

      {/* 메뉴에서 언어를 바꾸면 고른 값도 따라 바뀌게 새로 그린다. */}
      <form
        key={current.language_code}
        onSubmit={submit}
        className="sheet flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          학습 언어
          <select
            className="field"
            name="language_code"
            required
            defaultValue={current.language_code ?? ""}
          >
            <option value="" disabled>
              언어를 고르세요
            </option>
            {Object.entries(LANGUAGES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          목소리
          <select className="field" name="tts_voice" defaultValue={current.tts_voice}>
            {Object.entries(VOICES).map(([voice, name]) => (
              <option key={voice} value={voice}>
                {name}
              </option>
            ))}
          </select>
          <span className="text-sm text-muted">바꾼 목소리는 새 카드부터 적용됩니다.</span>
        </label>
        <label className="flex flex-col gap-1.5">
          하루 새 카드 (0~100)
          <input
            className="field"
            type="number"
            name="daily_new_limit"
            min={0}
            max={100}
            required
            defaultValue={current.daily_new_limit}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          하루 복습 상한 (1~1000)
          <input
            className="field"
            type="number"
            name="daily_review_limit"
            min={1}
            max={1000}
            required
            defaultValue={current.daily_review_limit}
          />
        </label>
        <button className="btn btn-primary" disabled={save.isPending}>
          {save.isPending ? "저장 중…" : "저장"}
        </button>
        <p role="status" className={`min-h-6 ${save.isError ? "text-wrong" : ""}`}>
          {save.isError && save.error.message}
          {save.isSuccess && "저장했습니다."}
        </p>
        {save.isSuccess && languageChanged && (
          <Link className="btn" to="/words">
            다음: 단어장에서 기본 단어 불러오기
          </Link>
        )}
      </form>

      <section className="flex flex-col items-start gap-2">
        <h2 className="text-lg font-bold">내보내기</h2>
        <p className="text-sm text-muted">
          무료 요금제에는 자동 백업이 없습니다. 주 1회 내보내기를 권합니다.
        </p>
        <button
          type="button"
          className="btn"
          disabled={backup.isPending}
          onClick={() => backup.mutate()}
        >
          {backup.isPending ? "내보내는 중…" : "전체 내보내기"}
        </button>
        {backup.isError && (
          <p role="alert" className="text-wrong">
            {backup.error.message}
          </p>
        )}
      </section>

      <button type="button" className="btn self-start" onClick={logout}>
        로그아웃
      </button>
    </div>
  );
}
