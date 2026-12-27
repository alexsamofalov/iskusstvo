import { describe, expect, it } from "vitest";
import { timeline } from "./timeline";

const work = (name: string, from?: number, to = from) => ({
  name,
  year: from === undefined ? null : { from, to: to!, circa: false },
});

describe("artist timeline", () => {
  it("groups works by year, latest first, the undated last", () => {
    const groups = timeline([
      work("early", 1870),
      work("undated"),
      work("late", 1906),
      work("long", 1870, 1875),
      work("also early", 1870),
    ]);
    expect(groups.map((g) => [g.year, g.works.map((w) => w.name)])).toEqual([
      [1906, ["late"]],
      [1870, ["long", "early", "also early"]],
      [null, ["undated"]],
    ]);
    expect(timeline([])).toEqual([]);
  });
});
