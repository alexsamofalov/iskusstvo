/** Which books or poems a shelf shows. */
export interface ShelfFilter {
  mood?: string;
  country?: string;
  century?: number;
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
  if (page > 1) params.set("page", String(page));
  return params.size ? `${path}?${params}` : path;
}
