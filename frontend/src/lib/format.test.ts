import { describe, expect, it } from "vitest";
import { byline, formatDay, formatDuration, formatYears, lifeYears } from "./format";

describe("format", () => {
  it("writes years as a painting's label does", () => {
    expect(formatYears({ from: 1665, to: 1665, circa: false })).toBe("1665");
    expect(formatYears({ from: 1660, to: 1660, circa: true })).toBe("c. 1660");
    expect(formatYears({ from: 1830, to: 1832, circa: false })).toBe("1830–1832");
    expect(formatYears(null)).toBeUndefined();
  });

  it("writes a duration as a player does", () => {
    expect(formatDuration(273_000)).toBe("4:33");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(null)).toBeUndefined();
  });

  it("joins only the parts that exist", () => {
    expect(byline("Claude Monet", undefined, "1906", null, "Oil on canvas")).toBe(
      "Claude Monet · 1906 · Oil on canvas",
    );
  });

  it("names a calendar day", () => {
    expect(formatDay("2026-12-23")).toBe("Wednesday, 23 December");
  });

  it("writes life years with what is known", () => {
    expect(lifeYears(1840, 1926)).toBe("1840–1926");
    expect(lifeYears(1951, null)).toBe("born 1951");
    expect(lifeYears(null, 1606)).toBe("died 1606");
    expect(lifeYears()).toBeUndefined();
  });
});
