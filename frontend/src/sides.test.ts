import { describe, expect, test } from "vitest";
import {
  type Content,
  flip,
  hiddenWords,
  hide,
  hideWords,
  segments,
  shownSides,
  sidesName,
  togglePart,
  withoutBlank,
} from "./sides";

const card: Content = {
  shown_word: "perro",
  definition_target: "animal que ladra",
  meaning_ko: "",
  sentence: "El perro ladra.",
  cloze_front: "El ____ ladra.",
  cloze_other: "",
  personal_note: "",
  image_url: null,
  image_attribution: null,
  word_audio_url: null,
};

describe("빈칸", () => {
  const words = (sentence: string, blanked: string, lang = "es-ES") => {
    const parts = segments(sentence, lang);
    return hiddenWords(parts, blanked).map((i) => parts[i]);
  };

  test("가려진 낱말을 찾고 다시 가리면 같은 문장이 된다", () => {
    const parts = segments("Yo voy a casa, ¿y tú?", "es-ES");
    const blanked = "Yo ____ a casa, ¿y ____?";
    const hidden = hiddenWords(parts, blanked);
    expect(hidden.map((i) => parts[i])).toEqual(["voy", "tú"]);
    expect(hide(parts, hidden)).toBe(blanked);
  });

  test("빈칸 하나가 여러 낱말을 가려도 찾는다", () => {
    expect(words("I take off my hat.", "I ____ my hat.", "en-US")).toEqual(["take", "off"]);
  });

  test("띄어쓰기가 없는 말과 프랑스어의 줄임도 나눈다", () => {
    expect(words("我喜欢喝咖啡。", "我喜欢喝____。", "cmn-CN")).toEqual(["咖啡"]);
    expect(words("J'aime l'eau.", "J'aime l'____.", "fr-FR")).toEqual(["eau"]);
  });

  test("문장과 맞지 않으면 비어 있다", () => {
    expect(words("El gato come.", "El ____ ladra.")).toEqual([]);
    expect(words("El gato come.", "El gato come.")).toEqual([]);
  });

  test("같은 낱말을 대소문자와 상관없이 가린다", () => {
    expect(hideWords(segments("Perro grande.", "es-ES"), ["perro"])).toBe("____ grande.");
    expect(hideWords(segments("Un gato.", "es-ES"), ["perro"])).toBe("");
  });

  test("빈칸 자리를 없앤다", () => {
    expect(withoutBlank("El ____ ladra.")).toBe("El ladra.");
    expect(withoutBlank("Veo un ____.")).toBe("Veo un.");
  });
});

describe("앞면과 뒷면", () => {
  test("내용이 없는 조각은 보이지 않는다", () => {
    expect(shownSides({ ...card, front_parts: ["image", "cloze"], back_parts: ["word", "note"] })).toEqual({
      front: ["cloze"],
      back: ["word"],
    });
  });

  test("음성이 없는 듣기 카드는 그림이나 설명을 대신 보여 준다", () => {
    const listening = { ...card, front_parts: ["audio" as const], back_parts: ["word" as const, "definition" as const] };
    expect(shownSides(listening)).toEqual({ front: ["definition"], back: ["word"] });
    expect(shownSides({ ...listening, image_url: "a.webp" }).front).toEqual(["image"]);
  });

  test("다른 면에 있던 조각은 옮긴다", () => {
    const sides = { front: ["word" as const], back: ["image" as const] };
    expect(togglePart(sides, "front", "image")).toEqual({ front: ["word", "image"], back: [] });
    expect(togglePart(sides, "front", "word")).toEqual({ front: [], back: ["image"] });
  });

  test("뒤집어도 소리와 내 기억은 뒷면에 남는다", () => {
    expect(flip({ front: ["word"], back: ["audio", "meaning", "note"] })).toEqual({
      front: ["meaning"],
      back: ["word", "audio", "note"],
    });
    expect(flip({ front: ["word"], back: ["audio"] })).toEqual({ front: ["audio"], back: ["word"] });
  });

  test("추천 조합은 순서가 달라도 이름을 찾고, 아니면 조각 이름을 잇는다", () => {
    expect(sidesName({ front: ["image"], back: ["note", "audio", "word"] })).toBe("이미지 → 단어");
    expect(sidesName({ front: ["meaning"], back: ["word", "audio"] })).toBe("뜻 (한국어) → 단어");
  });
});
