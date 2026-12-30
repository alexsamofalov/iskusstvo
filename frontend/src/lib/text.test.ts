import { describe, expect, it } from "vitest";
import { capitalize, excerpt, poemOpening, poemText, surname } from "./text";

describe("text", () => {
  it("cuts a text after its first sentences, within the first paragraph", () => {
    expect(excerpt("One. Two! Three? Four.", 2)).toBe("One. Two!");
    expect(excerpt("Only this.\n\nNot this.", 3)).toBe("Only this.");
    expect(excerpt("“Quoted.” Next.", 1)).toBe("“Quoted.”");
    expect(excerpt("From his oratorio Elijah, Op. 70. It was sung first. Then more.", 1)).toBe(
      "From his oratorio Elijah, Op. 70.",
    );
    expect(excerpt("A poem by G. K. Chesterton. Second.", 1)).toBe("A poem by G. K. Chesterton.");
    expect(excerpt(null)).toBeUndefined();
  });

  it("opens a poem with its first stanza", () => {
    expect(poemOpening("\nA\nB\n\nC", 4)).toEqual(["A", "B"]);
    expect(poemOpening("1\n2\n3\n4\n5", 4)).toEqual(["1", "2", "3", "4"]);
    expect(poemOpening(undefined)).toEqual([]);
  });

  it("prefers a poem's English text", () => {
    const texts = [
      { text: "Волна", language: { code: "ru" } },
      { text: "Wave", language: { code: "en" } },
    ];
    expect(poemText(texts)).toBe("Wave");
    expect(poemText([texts[0]!])).toBe("Волна");
  });

  it("finds a surname", () => {
    expect(surname("Frédéric Chopin")).toBe("Chopin");
    expect(capitalize("jazz musician")).toBe("Jazz musician");
  });
});
