/** The ending of an ordinal: 1st, 2nd, 3rd, 4th… 11th, 12th, 13th… 21st. */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** "19th century", "5th century BC"; `short` gives "19th c.", for a chip. */
export function formatCentury(century: number, short = false): string {
  const word = short ? "c." : "century";
  return century > 0
    ? `${ordinal(century)} ${word}`
    : `${ordinal(-century)} ${word} BC`;
}

/** A filter's value from the address: a slug, or nothing. */
export function parseSlug(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9-]{1,80}$/.test(value) ? value : undefined;
}

/** A century from the address ("19", "-5"), or nothing: the API takes -40 to 21, never 0. */
export function parseCentury(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^-?\d{1,2}$/.test(value)) return undefined;
  const n = Number(value);
  return n !== 0 && n >= -40 && n <= 21 ? n : undefined;
}

/** Centuries with their counts, as chips take terms: the slug is the number. */
export function centuryTerms(centuries: { century: number; works: number }[]) {
  return centuries.map(({ century, works }) => ({
    works,
    term: { slug: String(century), name: formatCentury(century, true) },
  }));
}
