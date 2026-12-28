import { describe, expect, it } from "vitest";
import { bookmarkAt, newerPlace, parseBookmarks, parsePlace, toggleBookmark } from "./marks";

describe("reading place and bookmarks", () => {
  it("reads a saved place, or nothing", () => {
    expect(parsePlace('{"chapter":3,"at":0.4}')).toEqual({ chapter: 3, at: 0.4 });
    expect(parsePlace('{"chapter":3,"at":7}')).toEqual({ chapter: 3, at: 1 });
    expect(parsePlace('{"chapter":-1,"at":0}')).toBeNull();
    expect(parsePlace("nope")).toBeNull();
  });

  it("adds a bookmark in reading order, and takes it away again", () => {
    const one = toggleBookmark([], { chapter: 4, at: 0.5 }, "IV", 1);
    const two = toggleBookmark(one, { chapter: 2, at: 0.1 }, "II", 2);
    expect(two.map((b) => b.title)).toEqual(["II", "IV"]);
    expect(bookmarkAt(two, { chapter: 4, at: 0.51 })?.title).toBe("IV");
    expect(toggleBookmark(two, { chapter: 4, at: 0.505 }, "IV", 3).map((b) => b.title)).toEqual([
      "II",
    ]);
    expect(parseBookmarks(JSON.stringify(two))).toEqual(two);
    expect(parseBookmarks('[{"chapter":1}]')).toEqual([]);
  });
});

describe("places across devices", () => {
  it("keeps when a place was read, and drops a broken time", () => {
    expect(parsePlace('{"chapter":3,"at":0.5,"t":1700}')).toEqual({ chapter: 3, at: 0.5, t: 1700 });
    expect(parsePlace('{"chapter":3,"at":0.5,"t":"soon"}')).toEqual({ chapter: 3, at: 0.5 });
  });

  it("opens at the account's place only when it was read later", () => {
    const account = { chapter: 7, at: 0.2, t: 2000 };
    expect(newerPlace({ chapter: 2, at: 0, t: 1000 }, account)).toBe(account);
    expect(newerPlace({ chapter: 2, at: 0, t: 3000 }, account)).toBeNull();
    expect(newerPlace(null, account)).toBe(account);
    expect(newerPlace({ chapter: 2, at: 0 }, account)).toBe(account);
    expect(newerPlace({ chapter: 2, at: 0, t: 1000 }, null)).toBeNull();
  });
});
