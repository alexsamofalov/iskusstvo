/** The reader's settings, as the design's settings panel offers them. */
export interface ReaderSettings {
  /** Text size in px, 15–30. */
  size: number;
  font: "literata" | "cormorant" | "atkinson" | "inter";
  spacing: "compact" | "normal" | "relaxed";
  width: "narrow" | "medium" | "wide";
  /** Null follows the site's day or night. */
  paper: "paper" | "sepia" | "dusk" | "night" | null;
  justify: boolean;
}

export const SETTINGS_KEY = "pagesiq-reader";

/** Moods the reader offers music in, to read by. */
export const QUIET_MOODS = ["calm", "melancholic", "romantic", "nostalgic", "solemn"] as const;

export const DEFAULT_SETTINGS: ReaderSettings = {
  size: 21,
  font: "cormorant",
  spacing: "normal",
  width: "medium",
  paper: null,
  justify: false,
};

export const FONTS = [
  { key: "cormorant", label: "Garamond", family: "var(--font-cormorant), Georgia, serif" },
  { key: "literata", label: "Literata", family: "var(--font-literata-face), Georgia, serif" },
  { key: "atkinson", label: "Legible", family: "var(--font-atkinson), system-ui, sans-serif" },
  { key: "inter", label: "Sans", family: "var(--font-inter), system-ui, sans-serif" },
] as const;

export const PAPERS = [
  { key: "paper", label: "Paper", bg: "#FBF8F1", ink: "#24211D" },
  { key: "sepia", label: "Sepia", bg: "#F4EAD7", ink: "#3A2E21" },
  { key: "dusk", label: "Dusk", bg: "#2A2825", ink: "#E2DACB" },
  { key: "night", label: "Night", bg: "#0F0F0E", ink: "#BDB7AC" },
] as const;

/** Reads saved settings, keeping only values the reader knows. */
export function parseSettings(raw: string | null): ReaderSettings {
  let saved: Partial<Record<keyof ReaderSettings, unknown>> = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    // A broken value: start over.
  }
  const pick = <T,>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  const size = Number(saved.size);
  return {
    size: Number.isFinite(size) ? Math.min(30, Math.max(15, Math.round(size))) : DEFAULT_SETTINGS.size,
    font: pick(saved.font, FONTS.map((f) => f.key), DEFAULT_SETTINGS.font),
    spacing: pick(saved.spacing, ["compact", "normal", "relaxed"] as const, DEFAULT_SETTINGS.spacing),
    width: pick(saved.width, ["narrow", "medium", "wide"] as const, DEFAULT_SETTINGS.width),
    paper: pick(saved.paper, [...PAPERS.map((p) => p.key), null], null),
    justify: saved.justify === true,
  };
}

/**
 * Sets the reader's CSS variables on `el` from saved settings. Self-contained (no imports, no
 * outer names), because it also runs as an inline script before the page paints.
 */
export function applyReaderSettings(el: HTMLElement, raw: string | null, siteNight: boolean) {
  let s: Record<string, unknown> = {};
  try {
    s = raw ? JSON.parse(raw) : {};
  } catch {}
  const palettes: Record<string, string[]> = {
    // bg, ink, muted, line, panel, highlight, accent, soft, scheme
    paper: ["#FBF8F1", "#24211D", "#6F6A61", "#E7E1D5", "#FFFFFF", "#F5E6BC", "#2B4A6B", "#EFEADF", "light"],
    sepia: ["#F4EAD7", "#3A2E21", "#6E5D48", "#E2D3B8", "#FBF4E6", "#EAD394", "#7A4B1E", "#EADDC4", "light"],
    dusk: ["#2A2825", "#E2DACB", "#A59D8F", "#403C37", "#33302C", "#5A4A24", "#C9B07A", "#3A3632", "dark"],
    night: ["#0F0F0E", "#BDB7AC", "#8C877E", "#272624", "#1A1918", "#3D3418", "#A9BCD3", "#222120", "dark"],
  };
  const fonts: Record<string, [string, number]> = {
    literata: ["var(--font-literata-face), Georgia, serif", 0],
    cormorant: ["var(--font-cormorant), Georgia, serif", 3],
    atkinson: ["var(--font-atkinson), system-ui, sans-serif", 0],
    inter: ["var(--font-inter), system-ui, sans-serif", -1],
  };
  const spacing: Record<string, number> = { compact: 1.5, normal: 1.75, relaxed: 2 };
  const widths: Record<string, number> = { narrow: 560, medium: 660, wide: 780 };
  const paper =
    typeof s.paper === "string" && palettes[s.paper] ? s.paper : siteNight ? "night" : "paper";
  const p = palettes[paper]!;
  const font = fonts[String(s.font)] ?? fonts.cormorant!;
  const size = Math.min(30, Math.max(15, Number(s.size) || 21));
  const justify = s.justify === true;
  const vars: Record<string, string> = {
    "--r-bg": p[0]!,
    "--r-ink": p[1]!,
    "--r-muted": p[2]!,
    "--r-line": p[3]!,
    "--r-panel": p[4]!,
    "--r-hl": p[5]!,
    "--r-accent": p[6]!,
    "--r-soft": p[7]!,
    "--r-font": font[0],
    "--r-size": `${size + font[1]}px`,
    "--r-leading": String(spacing[String(s.spacing)] ?? 1.75),
    "--r-measure": `${widths[String(s.width)] ?? 660}px`,
    "--r-align": justify ? "justify" : "left",
    "--r-gap": justify ? "0" : "0.9em",
    "--r-indent": justify ? "1.5em" : "0",
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.style.colorScheme = p[8]!;
  el.dataset.paper = paper;
}
