"use server";

import type { SalonPaintingFragment } from "@/gql/graphql";
import { getRelated, RELATED_END, RELATED_PAGE } from "./artwork.data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** More paintings like one, for the browser as it scrolls; null when they can't be had. */
export async function moreRelated(
  id: string,
  offset: number,
): Promise<{ items: SalonPaintingFragment[]; next: number | null } | null> {
  const sane =
    typeof id === "string" &&
    UUID.test(id) &&
    Number.isInteger(offset) &&
    offset >= 0 &&
    offset + RELATED_PAGE <= RELATED_END;
  if (!sane) return null;
  try {
    const items = await getRelated(id, offset);
    const next = offset + RELATED_PAGE;
    return { items, next: items.length === RELATED_PAGE && next < RELATED_END ? next : null };
  } catch {
    return null;
  }
}
