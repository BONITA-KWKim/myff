import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { api, type Schemas } from "../api/client";
import { useLanguage } from "../components/CardFace";
import ImagePicker, { IMAGE_SAVE_KEY } from "../components/ImagePicker";
import PresetPicker from "../components/PresetPicker";
import SentenceField from "../components/SentenceField";
import SidesEditor from "../components/SidesEditor";
import {
  BASIC_PRESETS,
  type Content,
  flip,
  hideWords,
  PARTS,
  segments,
  SENTENCE_PARTS,
  type Sides,
  sidesKey,
} from "../sides";

const SIDES_KEY = "card-sides";

const isReady = ({ front, back }: Sides) =>
  front.length > 0 && back.length > 0 && [...front, ...back].every((part) => PARTS.includes(part));

/** 지난번에 쓴 조합. 단어마다 다시 고르지 않게 기억해 둔다. */
function lastSides(): Sides[] {
  try {
    const saved: Sides[] = JSON.parse(localStorage.getItem(SIDES_KEY)!);
    if (saved.length && saved.every(isReady)) return saved;
  } catch {
    // 저장한 것이 없거나 알아볼 수 없으면 기본 조합을 쓴다.
  }
  return BASIC_PRESETS.slice(0, 2).map(({ front, back }) => ({ front, back }));
}

export default function CardNew() {
  const [params, setParams] = useSearchParams();
  // 저장할 때마다 key를 바꿔 입력칸을 통째로 비운다.
  const [round, setRound] = useState(0);
  const [done, setDone] = useState("");

  return (
    <CardForm
      key={round}
      done={done}
      // 저장한 직후에는 주소에 이전 단어가 아직 남아 있다.
      initialWord={round ? "" : (params.get("word") ?? "")}
      onSaved={(message) => {
        setDone(message);
        setParams({}, { replace: true });
        setRound(round + 1);
        window.scrollTo(0, 0);
      }}
    />
  );
}

function CardForm({
  done,
  initialWord,
  onSaved,
}: {
  done: string;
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
    sentence: "",
    cloze_front: "",
    cloze_other: "",
  });
  const [imageQuery, setImageQuery] = useState("");
  const [image, setImage] = useState<Schemas["ImageOut"] | null>(null);
  const [cards, setCards] = useState(() => lastSides().map(newCard));
  // 조각을 바꾸다 같은 조합이 되면 한 장만 만든다.
  const chosen = [...new Map(cards.map(({ sides }) => [sidesKey(sides), sides])).values()];

  // 단어장에서 눌러 온 단어의 id와 그 단어를 만난 문장. 주소로 바로 열거나 저장하고 나면 없다.
  // 저장 직후에는 지난 state가 잠깐 남을 수 있어, 빈 단어와는 맞추지 않는다.
  const state = useLocation().state;
  const picked = !!word && word === initialWord;
  const wordId: string | undefined = picked ? state?.wordId : undefined;
  const source: string = (picked && state?.sentence) || "";
  const lang = useLanguage();

  function apply({ image_query, ...sense }: Schemas["DraftSense"]) {
    setFields((old) => ({ ...old, ...sense }));
    setImageQuery(image_query);
  }

  const draft = useMutation({
    mutationFn: (term: string) =>
      api<Schemas["CardDraft"]>("/cards/draft", {
        method: "POST",
        body: { word: term, sentence: source },
      }),
  });
  function askDraft() {
    if (!word.trim() || draft.isPending) return;
    draft.mutate(word.trim(), {
      onSuccess: ({ senses }) => {
        if (senses.length === 1) apply(senses[0]!);
      },
    });
  }

  // 실패로 보여도 서버에는 저장됐을 수 있다. 같은 내용을 다시 보내면 id도 같게 해 두 번 만들지 않는다.
  const sent = useRef({ content: "", id: "" });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...fields, word, cards: chosen, image_media_id: image?.id ?? null };
      const content = JSON.stringify(body);
      if (content !== sent.current.content) sent.current = { content, id: crypto.randomUUID() };
      return api<Schemas["CardOut"][]>("/cards", {
        method: "POST",
        body: { ...body, id: sent.current.id },
      });
    },
    onSuccess: (saved) => {
      localStorage.setItem(SIDES_KEY, JSON.stringify(chosen));
      queryClient.invalidateQueries({ queryKey: ["today"] });
      queryClient.invalidateQueries({ queryKey: ["words"] });
      const spread = saved.length > 1 ? " 같은 단어의 카드는 하루에 한 장씩 나옵니다." : "";
      onSaved(`'${word.trim()}' 카드 ${saved.length}장을 만들었습니다.${spread}`);
    },
  });

  const navigate = useNavigate();
  const removeWord = useMutation({
    mutationFn: () => api(`/words/${wordId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["words"] }); // 돌아간 단어장에 뺀 단어가 남아 보이지 않게
      navigate(-1);
    },
  });

  /** 카드 구성을 바꾸면 몇 번째 카드가 문제라는 지난 오류는 맞지 않으므로 지운다. */
  function change(next: typeof cards) {
    setCards(next);
    save.reset();
  }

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
  const senses = draft.data?.senses ?? [];
  const content: Content = {
    ...fields,
    shown_word: word,
    image_url: image?.url ?? null,
    image_attribution: null,
    word_audio_url: null,
  };
  const needsSentence = chosen.some(({ front, back }) =>
    [...front, ...back].some((part) => SENTENCE_PARTS.includes(part)),
  );

  return (
    <form onSubmit={submit}>
      <section className="band -mt-5 pt-7 pb-6">
        <h1 className="text-[30px] leading-tight font-bold tracking-tight sm:text-[34px]">
          카드 만들기
        </h1>
        <p role="status" className="mb-4 text-[15px] text-on-accent-muted">
          {done || "앞면과 뒷면의 조합을 고르세요. 고른 만큼 카드가 만들어집니다."}
        </p>
        <PresetPicker
          chosen={chosen}
          onToggle={(sides) => {
            const rest = cards.filter((card) => sidesKey(card.sides) !== sidesKey(sides));
            change(rest.length < cards.length ? rest : [...cards, newCard(sides)]);
          }}
          onBlank={() => change([...cards, newCard({ front: [], back: [] })])}
        />
      </section>

      <div className="grid gap-x-8 gap-y-6 pt-6 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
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
          {source && (
            <div>
              <p className="text-sm text-muted">글에서 만난 문장</p>
              <p lang={lang} className="font-word text-lg wrap-anywhere">
                {source}
              </p>
              <p className="text-sm text-muted">AI 초안을 받을 때 이 문장도 함께 보냅니다.</p>
              {needsSentence && fields.sentence !== source && (
                <button
                  type="button"
                  className={LINK}
                  onClick={() =>
                    setFields({
                      ...fields,
                      sentence: source,
                      cloze_front: hideWords(segments(source, lang), [word]),
                      cloze_other: "",
                    })
                  }
                >
                  이 문장을 예문으로 쓰기
                </button>
              )}
            </div>
          )}
          {wordId && (
            <button
              type="button"
              className={`${LINK} self-start`}
              disabled={removeWord.isPending}
              onClick={() => {
                if (confirm(`‘${word}’ 단어를 단어장에서 뺄까요?`)) removeWord.mutate();
              }}
            >
              단어장에서 빼기
            </button>
          )}
          {removeWord.isError && (
            <p role="alert" className="text-sm text-wrong">
              {removeWord.error.message}
            </p>
          )}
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
            뜻 (원문)
            <textarea {...input("definition_target")} rows={2} />
          </label>
          <label className="flex flex-col gap-1.5">
            뜻 (한국어)
            <input {...input("meaning_ko")} />
          </label>
          {needsSentence && (
            <SentenceField
              value={fields}
              word={word}
              onChange={(value) => setFields({ ...fields, ...value })}
            />
          )}
          <ImagePicker value={image} onChange={setImage} query={imageQuery || word} />
          <label className="flex flex-col gap-1.5">
            내 기억 한 줄
            <input {...input("personal_note")} />
          </label>
        </div>

        <div className="flex min-w-0 flex-col gap-5 sm:sticky sm:top-4 sm:max-h-[calc(100dvh-2rem)] sm:self-start">
          <h2 className="text-xl font-bold">만들어질 카드 {chosen.length}장</h2>
          <div className="flex min-h-0 flex-col gap-5 sm:-mr-3 sm:overflow-y-auto sm:pr-3">
            {cards.map(({ id, sides }) => (
              <SidesEditor
                key={id}
                sides={sides}
                card={content}
                onChange={(next) =>
                  change(cards.map((card) => (card.id === id ? { id, sides: next } : card)))
                }
              >
                <button
                  type="button"
                  className={LINK}
                  onClick={() => change([...cards, newCard(flip(sides))])}
                >
                  뒤집은 카드 추가
                </button>
                <button
                  type="button"
                  className={LINK}
                  onClick={() => change(cards.filter((card) => card.id !== id))}
                >
                  빼기
                </button>
              </SidesEditor>
            ))}
          </div>
          {save.isError && (
            <p role="alert" className="text-sm text-wrong">
              {save.error.message}
            </p>
          )}
          <p role="status" className="text-sm text-muted">
            {save.isPending && "저장하고 음성을 만드는 중…"}
            {savingImage && "이미지 저장이 끝나면 카드를 저장할 수 있습니다."}
            {!cards.length && "카드 조합을 하나 이상 고르세요."}
            {!chosen.every(isReady) && "직접 고른 카드의 앞면과 뒷면에 조각을 놓아 주세요."}
          </p>
          <button
            className="btn btn-primary"
            disabled={save.isPending || savingImage || !cards.length || !chosen.every(isReady)}
          >
            저장
          </button>
        </div>
      </div>
    </form>
  );
}

const newCard = (sides: Sides) => ({ id: crypto.randomUUID(), sides });
const LINK = "min-h-11 cursor-pointer underline underline-offset-4";
