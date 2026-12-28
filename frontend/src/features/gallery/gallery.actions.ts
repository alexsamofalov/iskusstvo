"use server";

import type { SalonPaintingFragment } from "@/gql/graphql";
import { getGallery, PAGE_SIZE } from "./gallery.data";

const TERM = /^[a-z0-9-]{1,80}$/;
/** The API skips at most 100,000 paintings. */
const LAST_PAGE = Math.floor(100_000 / PAGE_SIZE) + 1;

/** A further page of the gallery, for the browser as it scrolls; null when it can't be had. */
export async function moreGallery(
  mood: string | undefined,
  style: string | undefined,
  page: number,
): Promise<{ items: SalonPaintingFragment[]; next: number | null } | null> {
  const term = (t: unknown) => (typeof t === "string" && TERM.test(t) ? t : undefined);
  if (!Number.isInteger(page) || page < 1 || page > LAST_PAGE) return null;
  try {
    const gallery = await getGallery(term(mood), term(style), page);
    const last = Math.ceil(gallery.total / PAGE_SIZE);
    return { items: gallery.paintings, next: page < last && page < LAST_PAGE ? page + 1 : null };
  } catch {
    return null;
  }
}
