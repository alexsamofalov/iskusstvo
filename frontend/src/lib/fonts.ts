import {
  Atkinson_Hyperlegible,
  Cormorant_Garamond,
  Inter,
  Literata,
} from "next/font/google";

/** Interface text. */
export const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
});

/** Titles, quotes and verse. */
export const cormorant = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
});

/** The reader's default typeface. */
export const literata = Literata({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  variable: "--font-literata-face",
});

/** The reader's most legible typeface. */
export const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
});

export const fontVariables = [inter, cormorant, literata, atkinson]
  .map((f) => f.variable)
  .join(" ");
