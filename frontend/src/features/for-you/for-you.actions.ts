"use server";

import { getForYou, type FeedWork } from "./for-you.data";

/** The next page of the feed, for the browser as it scrolls; null when it can't be had. */
export async function moreForYou(
  after: string,
): Promise<{ items: FeedWork[]; next: string | null } | null> {
  if (typeof after !== "string" || !/^\d{1,4}$/.test(after)) return null;
  try {
    const page = await getForYou(after);
    return { items: page.items, next: page.next ?? null };
  } catch {
    return null;
  }
}
