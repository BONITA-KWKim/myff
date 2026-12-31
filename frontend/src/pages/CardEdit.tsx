import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { api, type Schemas } from "../api/client";
import AudioButton from "../components/AudioButton";
import ImagePicker, { IMAGE_SAVE_KEY } from "../components/ImagePicker";
import SentenceField from "../components/SentenceField";
import SidesEditor from "../components/SidesEditor";
import { SENTENCE_PARTS, sidesKey } from "../sides";

export default function CardEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { key } = useLocation();

  function leave() {
    // 주소로 바로 들어온 경우에는 돌아갈 화면이 없다.
    if (key === "default") navigate("/words");
    else navigate(-1);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">카드 고치기</h1>
      <CardEditor id={id!} onSaved={leave} onRemoved={leave} />
    </div>
  );
}

type Done = { onSaved: () => void; onRemoved: () => void };

/** 카드 한 장을 고치는 칸. 학습 화면에서는 창 안에 연다. */
export function CardEditor({ id, ...done }: { id: string } & Done) {
  const card = useQuery({
    queryKey: ["cards", id],
    queryFn: () => api<Schemas["CardOut"]>(`/cards/${id}`),
    // 입력칸의 처음 값이 되므로 낡은 캐시를 쓰지 않는다.
    gcTime: 0,
  });

  return (
    <>
      {card.isPending && <p role="status">불러오는 중…</p>}
      {card.isError && (
        <p role="alert" className="text-wrong">
          {card.error.message}
        </p>
      )}
      {card.data && <EditForm key={card.data.id} card={card.data} {...done} />}
    </>
  );
}

function EditForm({ card, onSaved, onRemoved }: { card: Schemas["CardOut"] } & Done) {
  const queryClient = useQueryClient();
  const savingImage = useIsMutating({ mutationKey: IMAGE_SAVE_KEY }) > 0;
  const [fields, setFields] = useState({
    shown_word: card.shown_word,
    sentence: card.sentence,
    cloze_front: card.cloze_front,
    cloze_other: card.cloze_other,
    definition_target: card.definition_target,
    meaning_ko: card.meaning_ko,
    personal_note: card.personal_note,
  });
  // 주소를 못 받았어도 이미지는 있다. 없는 것으로 보면 저장할 때 지워진다.
  const [image, setImage] = useState(
    card.image_media_id ? { id: card.image_media_id, url: card.image_url ?? "" } : null,
  );
  const saved = { front: card.front_parts, back: card.back_parts };
  const [sides, setSides] = useState(saved);
  const usesSentence = (parts: typeof sides) =>
    [...parts.front, ...parts.back].some((part) => SENTENCE_PARTS.includes(part));

  const audio = useMutation({
    mutationFn: () =>
      api<Schemas["CardOut"]>("/audio", { method: "POST", body: { card_id: card.id } }),
    onSuccess: (next) => queryClient.setQueryData(["cards", card.id], next),
  });

  const save = useMutation({
    mutationFn: () => {
      const body: Schemas["CardUpdate"] = {};
      for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
        if (fields[name] !== card[name]) body[name] = fields[name];
      }
      if (sidesKey(sides) !== sidesKey(saved)) {
        body.front_parts = sides.front;
        body.back_parts = sides.back;
      }
      const imageId = image?.id ?? null;
      if (imageId !== card.image_media_id) body.image_media_id = imageId;
      return api<Schemas["CardOut"]>(`/cards/${card.id}`, { method: "PATCH", body });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["today"] });
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      onSaved();
    },
  });

  const remove = useMutation({
    mutationFn: () => api(`/cards/${card.id}`, { method: "DELETE" }),
    onSuccess: () => {
      // 뺀 카드가 목록에 잠깐이라도 다시 보이지 않게 비운다.
      queryClient.removeQueries({ queryKey: ["cards"] });
      onRemoved();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  const input = (name: keyof typeof fields) => ({
    className: "field",
    value: fields[name],
    maxLength: 1000,
    onChange: (e: { target: { value: string } }) =>
      setFields({ ...fields, [name]: e.target.value }),
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p>
        <strong>{card.word}</strong> <span className="text-muted">{card.part_of_speech}</span>
      </p>
      {card.status === "rework" && (
        <p className="sheet">
          여러 번 틀려서 쉬고 있는 카드입니다. 고쳐서 저장하면 1칸부터 다시 시작합니다.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <AudioButton url={card.word_audio_url} label="단어" />
        <AudioButton url={card.sentence_audio_url} label="문장" />
        {(!card.word_audio_url || (usesSentence(saved) && !card.sentence_audio_url)) && (
          <button
            type="button"
            className="btn"
            disabled={audio.isPending}
            onClick={() => audio.mutate()}
          >
            음성 만들기
          </button>
        )}
      </div>
      {audio.isPending && <p role="status">음성을 만드는 중…</p>}
      {audio.isError && (
        <p role="alert" className="text-sm text-wrong">
          {audio.error.message}
        </p>
      )}

      <SidesEditor
        sides={sides}
        card={{
          ...fields,
          image_url: image?.url ?? null,
          image_attribution: null,
          word_audio_url: card.word_audio_url,
        }}
        onChange={setSides}
      />
      <label className="flex flex-col gap-1.5">
        단어 표기
        <input {...input("shown_word")} required />
      </label>
      {usesSentence(sides) && (
        <SentenceField
          value={fields}
          word={card.word}
          onChange={(value) => setFields({ ...fields, ...value })}
        />
      )}
      <p className="text-sm text-muted">뜻은 이 단어의 같은 뜻으로 만든 다른 카드에도 적용됩니다.</p>
      <label className="flex flex-col gap-1.5">
        뜻 (원문)
        <textarea {...input("definition_target")} rows={2} />
      </label>
      <label className="flex flex-col gap-1.5">
        뜻 (한국어)
        <input {...input("meaning_ko")} />
      </label>
      <ImagePicker value={image} onChange={setImage} query={card.word} />
      <label className="flex flex-col gap-1.5">
        내 기억 한 줄
        <input {...input("personal_note")} />
      </label>

      {(save.isError || remove.isError) && (
        <p role="alert" className="text-sm text-wrong">
          {(save.error ?? remove.error)?.message}
        </p>
      )}
      {save.isPending && <p role="status">저장하는 중…</p>}
      <button className="btn btn-primary" disabled={save.isPending || remove.isPending || savingImage}>
        저장
      </button>
      <button
        type="button"
        className="btn"
        disabled={save.isPending || remove.isPending}
        onClick={() => {
          if (confirm("이 카드를 뺄까요? 되돌릴 수 없습니다.")) remove.mutate();
        }}
      >
        카드 빼기
      </button>
    </form>
  );
}
