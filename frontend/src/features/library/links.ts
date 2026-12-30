import type { ReadingLength } from "@/gql/graphql";
import { lengthSlug } from "@/lib/reading-length";

/** Which books or poems a shelf shows. */
export interface ShelfFilter {
  mood?: string;
  country?: string;
  century?: number;
  /** How long a novel takes to read; poems have none. */
  length?: ReadingLength;
  /** An artist's slug: their works. */
  artist?: string;
  /** Words searched for. */
  q?: string;
}

export type ShelfPath = "/books" | "/poems";

/**
 * A shelf's address with some of the filter changed (undefined clears a value), opening at its
 * first page or at `page`.
 */
export function shelfHref(
  path: ShelfPath,
  filter: ShelfFilter,
  change: Partial<ShelfFilter>,
  page = 1,
) {
  const next = { ...filter, ...change };
  const params = new URLSearchParams();
  if (next.mood) params.set("mood", next.mood);
  if (next.country) params.set("country", next.country);
  if (next.century !== undefined) params.set("century", String(next.century));
  if (next.length) params.set("length", lengthSlug(next.length));
  if (next.artist) params.set("artist", next.artist);
  if (next.q) params.set("q", next.q);
  if (page > 1) params.set("page", String(page));
  return params.size ? `${path}?${params}` : path;
}
