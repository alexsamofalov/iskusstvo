import { describe, expect, it } from "vitest";
import { waveform } from "./waveform";

describe("waveform", () => {
  it("keeps a track's shape, and differs between tracks", () => {
    expect(waveform("nocturne")).toEqual(waveform("nocturne"));
    expect(waveform("nocturne")).not.toEqual(waveform("gymnopedie"));
  });

  it("gives bars between 12 and 100 percent", () => {
    const bars = waveform("x", 80);
    expect(bars).toHaveLength(80);
    expect(Math.min(...bars)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...bars)).toBeLessThanOrEqual(100);
  });
});
