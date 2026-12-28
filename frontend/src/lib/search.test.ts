import { describe, expect, it } from "vitest";
import { parseQuery } from "./search";

describe("parseQuery", () => {
  it("takes words, tidied, within the limit", () => {
    expect(parseQuery("  water   lilies ")).toBe("water lilies");
    expect(parseQuery("   ")).toBeUndefined();
    expect(parseQuery(["monet"])).toBeUndefined();
    expect(parseQuery("x".repeat(81))).toBeUndefined();
  });
});
