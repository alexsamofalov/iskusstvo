export type Theme = "day" | "night";

export const THEME_KEY = "pagesiq-theme";

/**
 * Runs before the page paints, so a night reader never sees a day flash: it sets
 * data-theme on <html> from the saved choice, else from the system setting.
 */
export const THEME_SCRIPT = `(() => {
  try {
    const saved = localStorage.getItem(${JSON.stringify(THEME_KEY)});
    const night = saved ? saved === "night" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = night ? "night" : "day";
  } catch {}
})();`;
