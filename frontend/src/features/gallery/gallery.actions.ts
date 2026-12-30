"use server";

import type { SalonPaintingFragment } from "@/gql/graphql";
import { parseCentury, parseSlug } from "@/lib/filters";
import { parseQuery } from "@/lib/search";
import { getGallery, PAGE_SIZE } from "./gallery.data";
import type { Filter } from "./links";

/** The API skips at most 100,000 paintings. */
const LAST_PAGE = Math.floor(100_000 / PAGE_SIZE) + 1;

/** A further page of the gallery, for the browser as it scrolls; null when it can't be had. */
export async function moreGallery(
  filter: Filter,
  page: number,
): Promise<{ items: SalonPaintingFragment[]; next: number | null } | null> {
  if (!Number.isInteger(page) || page < 1 || page > LAST_PAGE) return null;
  const f = filter ?? {};
  try {
    const gallery = await getGallery(
      {
        mood: parseSlug(f.mood),
        style: parseSlug(f.style),
        country: parseSlug(f.country),
        century: f.century === undefined ? undefined : parseCentury(String(f.century)),
        artist: parseSlug(f.artist),
        q: parseQuery(f.q),
      },
      page,
    );
    const last = Math.ceil(gallery.total / PAGE_SIZE);
    return { items: gallery.paintings, next: page < last && page < LAST_PAGE ? page + 1 : null };
  } catch {
    return null;
  }
}
