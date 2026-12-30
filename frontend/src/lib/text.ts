// Words a full stop follows without ending the sentence: "Op. 70", "No. 2", "St. Petersburg".
const ABBREVIATIONS = new Set(["op", "no", "nos", "st", "mr", "mrs", "ms", "dr", "vol", "c", "ca", "cf", "vs", "jr", "sr"]);

/** The first `count` sentences of a text, or its first paragraph if that is shorter. */
export function excerpt(text: string | null | undefined, count = 2): string | undefined {
  if (!text) return undefined;
  const paragraph = text.trim().split(/\n\s*\n/)[0]!;
  // A sentence ends at . ! or ? (and any closing quotes), before a space and a capital or a quote.
  const end = /([.!?])["'”’)]*(?=\s+["“‘(]?\p{Lu}|\s*$)/gu;
  let found = 0;
  for (let m = end.exec(paragraph); m; m = end.exec(paragraph)) {
    const word = /(\p{L}+)\.$/u.exec(paragraph.slice(0, m.index + 1))?.[1];
    // An abbreviation, or an initial as in "G. K. Chesterton".
    if (m[1] === "." && word && (ABBREVIATIONS.has(word.toLowerCase()) || word.length === 1)) continue;
    if (++found === count) return paragraph.slice(0, m.index + m[0].length).trim();
  }
  return paragraph;
}

/**
 * A poem's opening: its first stanza, at most `max` lines. Long lines count as they are; the
 * design sets them centred, one per line.
 */
export function poemOpening(text: string | undefined, max = 4): string[] {
  if (!text) return [];
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim());
  while (lines[0] === "") lines.shift();
  const end = lines.indexOf("");
  return (end === -1 ? lines : lines.slice(0, end)).slice(0, max);
}

/** The text to show of a poem: English first, else the first it has. */
export function poemText(
  texts: { text: string; language: { code: string } }[] | undefined,
): string | undefined {
  return (texts?.find((t) => t.language.code === "en") ?? texts?.[0])?.text;
}

/** "Chopin" from "Frédéric Chopin": the last word, for a record's label. */
export function surname(name: string | undefined): string | undefined {
  return name?.trim().split(/\s+/).pop();
}

/** "jazz musician" → "Jazz musician". */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
