import { describe, expect, it } from "vitest";
import { centuryTerms, formatCentury, menuOptions, parseCentury, parseSlug } from "./filters";

describe("filters", () => {
  it("names centuries, either side of year 1", () => {
    expect(formatCentury(19)).toBe("19th century");
    expect(formatCentury(21, true)).toBe("21st c.");
    expect(formatCentury(12)).toBe("12th century");
    expect(formatCentury(2)).toBe("2nd century");
    expect(formatCentury(3)).toBe("3rd century");
    expect(formatCentury(-5)).toBe("5th century BC");
    expect(formatCentury(-1, true)).toBe("1st c. BC");
  });

  it("reads a century and a slug from the address, or nothing", () => {
    expect(parseCentury("19")).toBe(19);
    expect(parseCentury("-5")).toBe(-5);
    for (const bad of ["0", "22", "-41", "19th", "", undefined, ["19"]])
      expect(parseCentury(bad)).toBeUndefined();
    expect(parseSlug("france")).toBe("france");
    expect(parseSlug("France")).toBeUndefined();
    expect(parseSlug(["france"])).toBeUndefined();
  });

  it("makes chips of centuries", () => {
    expect(centuryTerms([{ century: 17, works: 3 }])).toEqual([
      { works: 3, term: { slug: "17", name: "17th c." } },
    ]);
  });

  it("links each menu option to the page with it chosen, or cleared when it is", () => {
    const terms = [
      { works: 4, term: { slug: "calm", name: "Calm" } },
      { works: 2, term: { slug: "dark", name: "Dark" } },
    ];
    expect(menuOptions(terms, "dark", (slug) => `/?mood=${slug ?? ""}`)).toEqual([
      { slug: "calm", name: "Calm", works: 4, on: false, href: "/?mood=calm" },
      { slug: "dark", name: "Dark", works: 2, on: true, href: "/?mood=" },
    ]);
  });
});
