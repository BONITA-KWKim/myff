import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { api, type Schemas } from "../api/client";
import AudioButton from "../components/AudioButton";
import ImagePicker, { IMAGE_SAVE_KEY } from "../components/ImagePicker";

export default function CardEdit() {
  const { id } = useParams();
  const card = useQuery({
    queryKey: ["cards", id],
    queryFn: () => api<Schemas["CardOut"]>(`/cards/${id}`),
    // 입력칸의 처음 값이 되므로 낡은 캐시를 쓰지 않는다.
    gcTime: 0,
  });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">카드 고치기</h1>
      {card.isPending && <p role="status">불러오는 중…</p>}
      {card.isError && (
        <p role="alert" className="text-wrong">
          {card.error.message}
        </p>
      )}
      {card.data && <EditForm key={card.data.id} card={card.data} />}
    </div>
  );
}

function EditForm({ card }: { card: Schemas["CardOut"] }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { key } = useLocation();
  const savingImage = useIsMutating({ mutationKey: IMAGE_SAVE_KEY }) > 0;
  const [fields, setFields] = useState({
    front: card.front,
    back: card.back,
    definition_target: card.definition_target,
    meaning_ko: card.meaning_ko,
    personal_note: card.personal_note,
  });
  const [image, setImage] = useState(
    card.image_media_id && card.image_url
      ? { id: card.image_media_id, url: card.image_url }
      : null,
  );
  const cloze = card.type === "cloze";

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
      const imageId = image?.id ?? null;
      if (imageId !== card.image_media_id) body.image_media_id = imageId;
      return api<Schemas["CardOut"]>(`/cards/${card.id}`, { method: "PATCH", body });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["today"] });
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      // 주소로 바로 들어온 경우에는 돌아갈 화면이 없다.
      if (key === "default") navigate("/words");
      else navigate(-1);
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
          여러 번 틀려서 쉬고 있는 카드입니다. 고쳐서 저장하면 레벨 1부터 다시 시작합니다.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <AudioButton url={card.word_audio_url} label="단어" />
        <AudioButton url={card.sentence_audio_url} label="문장" />
        {(!card.word_audio_url || (cloze && !card.sentence_audio_url)) && (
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

      {cloze && (
        <label className="flex flex-col gap-1.5">
          앞면: 빈칸 문장 (빈칸은 ____ 로)
          <input
            {...input("front")}
            required
            pattern=".*____.*"
            title="빈칸(____)을 넣어 주세요."
          />
        </label>
      )}
      <label className="flex flex-col gap-1.5">
        정답
        <input {...input("back")} required />
      </label>
      <p className="text-sm text-muted">설명과 한국어 뜻은 같은 뜻의 다른 카드에도 적용됩니다.</p>
      <label className="flex flex-col gap-1.5">
        설명 (배우는 언어)
        <textarea {...input("definition_target")} rows={2} />
      </label>
      <label className="flex flex-col gap-1.5">
        한국어 뜻
        <input {...input("meaning_ko")} />
      </label>
      <ImagePicker value={image} onChange={setImage} query={card.word} />
      <label className="flex flex-col gap-1.5">
        내 기억 한 줄
        <input {...input("personal_note")} />
      </label>

      {save.isError && (
        <p role="alert" className="text-sm text-wrong">
          {save.error.message}
        </p>
      )}
      {save.isPending && <p role="status">저장하는 중…</p>}
      <button className="btn btn-primary" disabled={save.isPending || savingImage}>
        저장
      </button>
    </form>
  );
}
