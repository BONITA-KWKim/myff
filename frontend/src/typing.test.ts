import { describe, expect, test } from "vitest";
import type { Content, Sides } from "./sides";
import { compare, typedAnswer } from "./typing";

const card: Content = {
  shown_word: "perro",
  definition_target: "animal que ladra",
  meaning_ko: "",
  sentence: "El perro ladra.",
  cloze_front: "El ____ ladra.",
  cloze_other: "El perro ____.",
  personal_note: "",
  image_url: null,
  image_attribution: null,
  word_audio_url: null,
};

describe("써 볼 말", () => {
  const cloze: Sides = { front: ["cloze"], back: ["word"] };
  const blank = (sentence: string, cloze_front: string, lang = "es-ES") =>
    typedAnswer(cloze, { ...card, sentence, cloze_front }, lang);

  test("빈칸에 가린 낱말", () => {
    expect(typedAnswer(cloze, card, "es-ES")).toBe("perro");
    expect(typedAnswer({ front: ["cloze_other"], back: ["note"] }, card, "es-ES")).toBe("ladra");
  });

  test("붙은 낱말은 사이 글자로 잇는다", () => {
    expect(blank("Yo me llamo Ana.", "Yo ____ ____ Ana.")).toBe("me llamo");
    expect(blank("Yo me llamo Ana.", "Yo ____ Ana.")).toBe("me llamo");
    expect(blank("J'aime l'eau.", "J'aime ________.", "fr-FR")).toBe("l'eau");
  });

  test("떨어진 낱말은 한 칸 띄운다", () => {
    expect(blank("Ich rufe dich an.", "Ich ____ dich ____.", "de-DE")).toBe("rufe an");
  });

  test("일본어와 중국어", () => {
    expect(blank("我喜欢喝咖啡。", "我喜欢喝____。", "cmn-CN")).toBe("咖啡");
    expect(blank("我喜欢喝咖啡。", "我____咖啡。", "cmn-CN")).toBe("喜欢喝");
    expect(blank("猫が好きです。", "____が好きです。", "ja-JP")).toBe("猫");
  });

  test("문장과 빈칸이 안 맞으면 없다", () => {
    expect(blank("El gato come.", "El ____ ladra.")).toBe("");
  });

  test("앞면을 보고 단어를 떠올리는 카드", () => {
    expect(typedAnswer({ front: ["image"], back: ["word"] }, card)).toBe("perro");
  });

  test("뜻이나 문장을 묻는 카드는 없다", () => {
    expect(typedAnswer({ front: ["word"], back: ["meaning"] }, card)).toBe("");
    expect(typedAnswer({ front: ["gap", "word"], back: ["sentence"] }, card)).toBe("");
    expect(typedAnswer({ front: ["gap"], back: ["word"] }, card)).toBe("");
    expect(typedAnswer({ front: ["image"], back: ["sentence"] }, card)).toBe("");
  });
});

describe("글자 비교", () => {
  const same = (text: string) => ({ text, kind: "same" });
  const extra = (text: string) => ({ text, kind: "extra" });
  const missing = (text: string) => ({ text, kind: "missing" });

  test("맞게 쓰면 모두 same", () => {
    expect(compare("  me   llamo ", "me llamo")).toEqual([same("me llamo")]);
    expect(compare("a\u0301rbol", "árbol")).toEqual([same("árbol")]);
    expect(compare("l’eau", "l'eau")).toEqual([same("l'eau")]);
  });

  test("바꿔 쓴 글자", () => {
    expect(compare("gato", "pato")).toEqual([extra("g"), missing("p"), same("ato")]);
    expect(compare("ab", "cd")).toEqual([extra("ab"), missing("cd")]);
  });

  test("빠진 글자와 더 쓴 글자", () => {
    expect(compare("pero", "perro")).toEqual([same("per"), missing("r"), same("o")]);
    expect(compare("perrro", "perro")).toEqual([same("perr"), extra("r"), same("o")]);
  });

  test("악센트는 다른 글자", () => {
    expect(compare("arbol", "árbol")).toEqual([extra("a"), missing("á"), same("rbol")]);
  });

  test("대소문자는 답대로 보인다", () => {
    expect(compare("haus", "Haus")).toEqual([same("Haus")]);
    expect(compare("PERRO", "perro")).toEqual([same("perro")]);
  });

  test("아무것도 안 쓰면 모두 빠짐", () => {
    expect(compare("  ", "perro")).toEqual([missing("perro")]);
  });

  test("일본어 글자", () => {
    expect(compare("がっこ", "がっこう")).toEqual([same("がっこ"), missing("う")]);
    expect(compare("か\u3099っこう", "がっこう")).toEqual([same("がっこう")]);
  });
});
