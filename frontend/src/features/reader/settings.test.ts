// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyReaderSettings, DEFAULT_SETTINGS, parseSettings } from "./settings";

/** Just enough of an element to collect what applyReaderSettings sets. */
function element() {
  const vars: Record<string, string> = {};
  const el = {
    style: { setProperty: (k: string, v: string) => (vars[k] = v), colorScheme: "" },
    dataset: {} as Record<string, string>,
  };
  return { el: el as unknown as HTMLElement, vars, raw: el };
}

describe("reader settings", () => {
  it("keeps only values the reader knows", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{broken")).toEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings(JSON.stringify({ size: 99, font: "comic", paper: "sepia", justify: true })),
    ).toEqual({ ...DEFAULT_SETTINGS, size: 30, paper: "sepia", justify: true });
  });

  it("sets the paper, type and measure as CSS variables", () => {
    const { el, vars, raw } = element();
    applyReaderSettings(
      el,
      JSON.stringify({ paper: "sepia", font: "cormorant", size: 20, width: "wide", justify: true }),
      true,
    );
    expect(vars).toMatchObject({
      "--r-bg": "#F4EAD7",
      "--r-size": "23px",
      "--r-measure": "780px",
      "--r-align": "justify",
      "--r-indent": "1.5em",
    });
    expect(raw.dataset.paper).toBe("sepia");
    expect(raw.style.colorScheme).toBe("light");
  });

  it("follows the site's night when no paper is chosen", () => {
    const { el, vars, raw } = element();
    applyReaderSettings(el, null, true);
    expect(vars["--r-bg"]).toBe("#0F0F0E");
    expect(raw.dataset.paper).toBe("night");
    applyReaderSettings(el, "{}", false);
    expect(raw.dataset.paper).toBe("paper");
  });
});
