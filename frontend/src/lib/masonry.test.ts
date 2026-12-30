import { describe, expect, it } from "vitest";
import { masonry } from "./masonry";

describe("masonry", () => {
  const h = (n: number) => n;

  it("puts each item in the shortest column so far", () => {
    expect(masonry([3, 1, 1, 1], 2, h)).toEqual([[3], [1, 1, 1]]);
    expect(masonry([1, 1, 1, 1, 1], 3, h)).toEqual([[1, 1], [1, 1], [1]]);
  });

  it("never moves what's placed when more items come", () => {
    const first = masonry([2, 1, 3, 1], 3, h);
    const more = masonry([2, 1, 3, 1, 2, 2], 3, h);
    first.forEach((col, i) => expect(more[i]!.slice(0, col.length)).toEqual(col));
  });

  it("gives empty columns for no items", () => {
    expect(masonry([], 2, h)).toEqual([[], []]);
  });
});
