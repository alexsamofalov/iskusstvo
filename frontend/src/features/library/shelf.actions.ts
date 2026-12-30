"use server";

import type { SalonPoemFragment, ShelfNovelFragment } from "@/gql/graphql";
import { parseCentury, parseSlug } from "@/lib/filters";
import { lengthSlug, parseLength } from "@/lib/reading-length";
import { parseQuery } from "@/lib/search";
import type { ShelfFilter } from "./links";
import { getShelf, SHELF_PAGE } from "./shelf.data";

/** The API skips at most 100,000 works. */
const LAST_PAGE = Math.floor(100_000 / SHELF_PAGE) + 1;

type Page<T> = { items: T[]; next: number | null } | null;

async function more(kind: "NOVEL" | "POEM", filter: ShelfFilter, page: number) {
  if (!Number.isInteger(page) || page < 1 || page > LAST_PAGE) return null;
  const f = filter ?? {};
  const shelf = await getShelf(
    kind,
    {
      mood: parseSlug(f.mood),
      country: parseSlug(f.country),
      century: f.century === undefined ? undefined : parseCentury(String(f.century)),
      length: typeof f.length === "string" ? parseLength(lengthSlug(f.length)) : undefined,
      artist: parseSlug(f.artist),
      q: parseQuery(f.q),
    },
    page,
  ).catch(() => null);
  if (!shelf) return null;
  const next = page * SHELF_PAGE < shelf.total && page < LAST_PAGE ? page + 1 : null;
  return { shelf, next };
}

/** A further page of novels, for the browser as it scrolls; null when it can't be had. */
export async function moreNovels(filter: ShelfFilter, page: number): Promise<Page<ShelfNovelFragment>> {
  const got = await more("NOVEL", filter, page);
  return got && { items: got.shelf.novels, next: got.next };
}

/** A further page of poems, for the browser as it scrolls; null when it can't be had. */
export async function morePoems(filter: ShelfFilter, page: number): Promise<Page<SalonPoemFragment>> {
  const got = await more("POEM", filter, page);
  return got && { items: got.shelf.poems, next: got.next };
}
