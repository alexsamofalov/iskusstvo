import { describe, expect, it } from "vitest";
import { lengthSlug, lengthTerms, parseLength } from "./reading-length";

describe("reading lengths", () => {
  it("reads a length from the address, and writes it back", () => {
    expect(parseLength("1-hour")).toBe("AN_HOUR");
    expect(parseLength("AN_HOUR")).toBeUndefined();
    expect(parseLength(["1-hour"])).toBeUndefined();
    expect(lengthSlug("TEN_MINUTES")).toBe("10-min");
  });

  it("offers the lengths that hold a novel, and the chosen one", () => {
    const counts = [
      { length: "TEN_MINUTES", works: 0 },
      { length: "AN_HOUR", works: 3 },
    ] as const;
    expect(lengthTerms([...counts], undefined)).toEqual([
      { works: 3, term: { slug: "1-hour", name: "1 hour read" } },
    ]);
    expect(lengthTerms([...counts], "TEN_MINUTES").map((t) => t.term.slug)).toEqual([
      "10-min",
      "1-hour",
    ]);
  });
});
