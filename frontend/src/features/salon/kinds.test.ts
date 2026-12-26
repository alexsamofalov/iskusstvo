import { describe, expect, it } from "vitest";
import { parseKind, shows } from "./kinds";

describe("feed kinds", () => {
  it("reads only known tabs", () => {
    expect(parseKind("music")).toBe("music");
    expect(parseKind("films")).toBeUndefined();
    expect(parseKind(["music", "prose"])).toBeUndefined();
  });

  it("shows every card on All, and a tab's own cards on a tab", () => {
    expect(shows(undefined, "set")).toBe(true);
    expect(shows("paintings", "dialogue")).toBe(true);
    expect(shows("paintings", "music")).toBe(false);
    expect(shows("prose", "set")).toBe(false);
  });
});
