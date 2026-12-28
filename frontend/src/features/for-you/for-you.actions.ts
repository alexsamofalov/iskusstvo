"use server";

import type { ReadingLength } from "@/gql/graphql";
import { lengthSlug, parseLength } from "@/lib/reading-length";
import { getForYou, type FeedWork } from "./for-you.data";

/** The next page of the feed, for the browser as it scrolls; null when it can't be had. */
export async function moreForYou(
  after: string,
  length?: ReadingLength,
): Promise<{ items: FeedWork[]; next: string | null } | null> {
  if (typeof after !== "string" || !/^\d{1,4}$/.test(after)) return null;
  const sane = typeof length === "string" ? parseLength(lengthSlug(length)) : undefined;
  if (length !== undefined && !sane) return null;
  try {
    const page = await getForYou(after, sane);
    return { items: page.items, next: page.next ?? null };
  } catch {
    return null;
  }
}
