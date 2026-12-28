import type { ReadingLength } from "@/gql/graphql";

/** The reading lengths a visitor can choose, shortest first, with their names in an address. */
export const LENGTHS = [
  { value: "TEN_MINUTES", slug: "10-min", name: "10 min read" },
  { value: "HALF_AN_HOUR", slug: "30-min", name: "30 min read" },
  { value: "AN_HOUR", slug: "1-hour", name: "1 hour read" },
  { value: "THREE_HOURS", slug: "3-hours", name: "3 hour read" },
  { value: "LONGER", slug: "longer", name: "Longer" },
] as const satisfies readonly { value: ReadingLength; slug: string; name: string }[];

/** A length from the address ("1-hour"), or nothing. */
export function parseLength(value: unknown): ReadingLength | undefined {
  return LENGTHS.find((l) => l.slug === value)?.value;
}

/** A length's name in an address. */
export function lengthSlug(length: ReadingLength): string {
  return LENGTHS.find((l) => l.value === length)?.slug ?? "";
}

/**
 * The lengths with their counts, as chips take terms (the slug is the address's): those that
 * hold a novel, and the chosen one always.
 */
export function lengthTerms(
  counts: { length: ReadingLength; works: number }[],
  current: ReadingLength | undefined,
) {
  return LENGTHS.flatMap(({ value, slug, name }) => {
    const works = counts.find((c) => c.length === value)?.works ?? 0;
    return works > 0 || value === current ? [{ works, term: { slug, name } }] : [];
  });
}
