import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { api, type Schemas } from "../api/client";
import { useLanguage } from "../components/CardFace";
import { HiddenFields } from "../components/FaceEditor";
import { IMAGE_SAVE_KEY } from "../components/ImagePicker";
import PresetPicker from "../components/PresetPicker";
import SidesEditor from "../components/SidesEditor";
import {
  BASIC_PRESETS,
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
  const [first] = useState(() => cards.map(({ id }) => id)); // 나중에 더한 카드만 튀어나온다.
  const added = useRef(""); // 방금 더해서 화면에 보여 줄 카드
  const listRef = useRef<HTMLDivElement>(null);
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

  /** 새 카드는 고른 곳에서 가까운 맨 위에 놓는다. */
  function add(sides: Sides) {
    const card = newCard(sides);
    added.current = card.id;
    change([card, ...cards]);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  const edit = (next: Partial<typeof fields>) => setFields({ ...fields, ...next });
  const written = { ...fields, shown_word: word };
  const senses = draft.data?.senses ?? [];
  const needsSentence = chosen.some(({ front, back }) =>
    [...front, ...back].some((part) => SENTENCE_PARTS.includes(part)),
  );

  return (
    <form onSubmit={submit} className="max-sm:-mb-9">
      <section className="band -mt-5 pt-4 pb-2">
        <h1 className="text-2xl font-bold tracking-tight">카드 만들기</h1>
        <p role="status" className="text-[15px] text-on-accent-muted">
          {done}
        </p>

        <div className="my-3 flex flex-col items-center gap-3 rounded-lg bg-sheet px-4 pb-3 text-center text-ink [&_:focus-visible]:outline-jade">
          <label className="-mx-4 self-stretch text-[13px] text-muted">
            <span className="block border-b-2 border-on-accent-muted py-1.5">단어</span>
            <input
              className="mt-3 w-[calc(100%-4rem)] border-b-2 border-sage-light pb-1 text-center font-word text-3xl font-bold text-ink outline-none focus:border-jade placeholder:font-sans placeholder:text-xl placeholder:font-normal placeholder:text-muted"
              placeholder="여기에 단어 쓰기"
              lang={lang}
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
            className="btn"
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
          <p role="status" className="text-sm text-muted empty:hidden">
            {draft.isPending && "초안을 만드는 중…"}
            {senses.length === 1 && "카드를 채웠습니다."}
            {senses.length > 1 && "뜻을 고르면 카드가 채워집니다."}
          </p>
          {draft.isError && (
            <p role="alert" className="text-sm text-wrong">
              {draft.error.message} 카드에 직접 쓸 수 있습니다.
            </p>
          )}
          {senses.length > 1 && (
            <ul className="flex flex-col gap-2 self-stretch">
              {senses.map((sense, i) => (
                <li key={i} className="pop-in">
                  <button
                    type="button"
                    className="btn w-full justify-start py-2 text-left [--press:0.96] aria-pressed:border-accent aria-pressed:bg-soft"
                    aria-pressed={fields.definition_target === sense.definition_target}
                    onClick={() => {
                      apply(sense);
                      reveal(listRef.current, "start");
                    }}
                  >
                    {sense.part_of_speech} · {sense.meaning_ko} · {sense.definition_target}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {wordId && (
            <button
              type="button"
              className={LINK}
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
        </div>

        <PresetPicker
          chosen={chosen}
          onToggle={(sides) => {
            const rest = cards.filter((card) => sidesKey(card.sides) !== sidesKey(sides));
            if (rest.length < cards.length) change(rest);
            else add(sides);
          }}
          onBlank={() => add({ front: [], back: [] })}
        />
      </section>

      <div ref={listRef} className="flex scroll-mt-4 flex-col gap-6 pt-5">
        {cards.map(({ id, sides }) => (
          <div
            key={id}
            ref={(element) => {
              if (!element || id !== added.current) return;
              added.current = "";
              reveal(element, "nearest");
            }}
            // 화면 아래에 고정한 저장 버튼에 가리지 않게 한다.
            className={`scroll-mt-4 scroll-mb-40 ${first.includes(id) ? "" : "pop-in"}`}
          >
            <SidesEditor
              sides={sides}
              card={written}
              word={word}
              image={image}
              imageQuery={imageQuery || word}
              onEdit={edit}
              onImage={setImage}
              onChange={(next) =>
                change(cards.map((card) => (card.id === id ? { id, sides: next } : card)))
              }
            >
              <button type="button" className={LINK} onClick={() => add(flip(sides))}>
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
          </div>
        ))}
        <HiddenFields cards={chosen} card={written} onEdit={edit} />
      </div>

      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-5 -mx-5 mt-5 flex flex-col gap-2 border-t border-line bg-paper px-5 py-3 sm:bottom-0">
        {save.isError && (
          <p role="alert" className="text-sm text-wrong">
            {save.error.message}
          </p>
        )}
        <p role="status" className="text-sm text-muted empty:hidden">
          {save.isPending && "저장하고 음성을 만드는 중…"}
          {savingImage && "이미지 저장이 끝나면 카드를 저장할 수 있습니다."}
          {!cards.length && "카드 조합을 하나 이상 고르세요."}
          {!chosen.every(isReady) && "직접 고른 카드의 앞면과 뒷면에 조각을 놓아 주세요."}
        </p>
        <button
          className="btn btn-primary"
          disabled={save.isPending || savingImage || !cards.length || !chosen.every(isReady)}
        >
          카드 {chosen.length}장 저장
        </button>
      </div>
    </form>
  );
}

/** 고른 결과가 화면 밖에 있으면 보이는 곳까지 옮긴다. */
function reveal(element: HTMLElement | null, block: ScrollLogicalPosition) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({ block, behavior: still ? "auto" : "smooth" });
}

const newCard = (sides: Sides) => ({ id: crypto.randomUUID(), sides });
const LINK = "min-h-11 cursor-pointer underline underline-offset-4";
