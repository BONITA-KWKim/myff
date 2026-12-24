import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useSearchParams } from "react-router";
import { api, type Schemas } from "../api/client";
import ImagePicker, { IMAGE_SAVE_KEY } from "../components/ImagePicker";

const TYPES = [
  ["picture", "그림"],
  ["listening", "듣기"],
  ["cloze", "빈칸 문장"],
] as const;

export default function CardNew() {
  const [params, setParams] = useSearchParams();
  // 저장할 때마다 key를 바꿔 입력칸을 통째로 비운다.
  const [round, setRound] = useState(0);
  const [done, setDone] = useState("");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">카드 만들기</h1>
      <p role="status">
        {done}
      </p>
      <CardForm
        key={round}
        initialWord={params.get("word") ?? ""}
        onSaved={(message) => {
          setDone(message);
          setParams({}, { replace: true });
          setRound(round + 1);
          window.scrollTo(0, 0);
        }}
      />
    </div>
  );
}

function CardForm({
  initialWord,
  onSaved,
}: {
  initialWord: string;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const savingImage = useIsMutating({ mutationKey: IMAGE_SAVE_KEY }) > 0;
  const [word, setWord] = useState(initialWord);
  const [fields, setFields] = useState({
    part_of_speech: "",
    definition_target: "",
    meaning_ko: "",
    personal_note: "",
    cloze_front: "",
    cloze_back: "",
  });
  const [imageQuery, setImageQuery] = useState("");
  const [image, setImage] = useState<Schemas["ImageOut"] | null>(null);
  const [types, setTypes] = useState<Schemas["CardCreate"]["types"]>(["picture", "listening"]);
  const [invalid, setInvalid] = useState("");

  function apply({ image_query, ...sense }: Schemas["DraftSense"]) {
    setFields((old) => ({ ...old, ...sense }));
    setImageQuery(image_query);
  }

  const draft = useMutation({
    mutationFn: (term: string) =>
      api<Schemas["CardDraft"]>("/cards/draft", { method: "POST", body: { word: term } }),
  });
  function askDraft() {
    if (!word.trim() || draft.isPending) return;
    draft.mutate(word.trim(), {
      onSuccess: ({ senses }) => {
        if (senses.length === 1) apply(senses[0]!);
      },
    });
  }

  const save = useMutation({
    mutationFn: () =>
      api<Schemas["CardOut"][]>("/cards", {
        method: "POST",
        body: { ...fields, word, types, image_media_id: image?.id ?? null },
      }),
    onSuccess: (cards) => {
      queryClient.invalidateQueries({ queryKey: ["today"] });
      queryClient.invalidateQueries({ queryKey: ["words"] });
      onSaved(`'${word.trim()}' 카드 ${cards.length}장을 만들었습니다.`);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const noFront = types.includes("picture") && !image && !fields.definition_target.trim();
    setInvalid(noFront ? "그림 카드에는 이미지나 설명이 필요합니다." : "");
    if (!noFront) save.mutate();
  }

  const input = (name: keyof typeof fields) => ({
    className: "field",
    value: fields[name],
    maxLength: 1000,
    onChange: (e: { target: { value: string } }) =>
      setFields({ ...fields, [name]: e.target.value }),
  });
  const senses = draft.data?.senses ?? [];

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        단어
        <input
          className="field"
          required
          autoFocus
          maxLength={100}
          autoCapitalize="none"
          value={word}
          onChange={(e) => {
            setWord(e.target.value);
            draft.reset();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            askDraft();
          }}
        />
      </label>
      <button
        type="button"
        className="btn self-start"
        disabled={!word.trim() || draft.isPending}
        onClick={askDraft}
      >
        AI 초안 받기
      </button>
      <p role="status" className="text-sm text-muted">
        {draft.isPending && "초안을 만드는 중…"}
        {senses.length > 1 && "뜻을 고르면 아래 칸이 채워집니다."}
      </p>
      {draft.isError && (
        <p role="alert" className="text-sm text-wrong">
          {draft.error.message} 아래 칸에 직접 쓸 수 있습니다.
        </p>
      )}
      {senses.length > 1 && (
        <ul className="flex flex-col gap-2">
          {senses.map((sense, i) => (
            <li key={i}>
              <button
                type="button"
                className="btn w-full justify-start py-2 text-left aria-pressed:border-accent aria-pressed:text-accent"
                aria-pressed={fields.definition_target === sense.definition_target}
                onClick={() => apply(sense)}
              >
                {sense.part_of_speech} · {sense.meaning_ko} · {sense.definition_target}
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="flex flex-col gap-1.5">
        품사
        <input {...input("part_of_speech")} />
      </label>
      <label className="flex flex-col gap-1.5">
        설명 (배우는 언어)
        <textarea {...input("definition_target")} rows={2} />
      </label>
      <label className="flex flex-col gap-1.5">
        한국어 뜻
        <input {...input("meaning_ko")} />
      </label>
      <ImagePicker value={image} onChange={setImage} query={imageQuery || word} />
      <label className="flex flex-col gap-1.5">
        내 기억 한 줄
        <input {...input("personal_note")} />
      </label>

      <fieldset className="flex flex-wrap gap-x-5">
        <legend>카드 종류</legend>
        {TYPES.map(([type, label]) => (
          <label key={type} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={types.includes(type)}
              onChange={(e) =>
                setTypes(e.target.checked ? [...types, type] : types.filter((t) => t !== type))
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      {types.includes("cloze") && (
        <>
          <label className="flex flex-col gap-1.5">
            빈칸 문장 (빈칸은 ____ 로)
            <input
              {...input("cloze_front")}
              required
              pattern=".*____.*"
              title="빈칸(____)을 넣어 주세요."
            />
          </label>
          <label className="flex flex-col gap-1.5">
            완성 문장
            <input {...input("cloze_back")} required />
          </label>
        </>
      )}

      {(invalid || save.isError) && (
        <p role="alert" className="text-sm text-wrong">
          {invalid || save.error?.message}
        </p>
      )}
      <p role="status" className="text-sm text-muted">
        {save.isPending && "저장하고 음성을 만드는 중…"}
        {savingImage && "이미지 저장이 끝나면 카드를 저장할 수 있습니다."}
        {types.length === 0 && "카드 종류를 하나 이상 고르세요."}
      </p>
      <button
        className="btn btn-primary"
        disabled={save.isPending || savingImage || types.length === 0}
      >
        저장
      </button>
    </form>
  );
}
