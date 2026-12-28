"use server";

import { getForYou, type ForYouPage } from "./for-you.data";

/** The next page of the feed, for the browser as it scrolls; null when it can't be had. */
export async function moreForYou(after: string): Promise<ForYouPage | null> {
  if (typeof after !== "string" || !/^\d{1,4}$/.test(after)) return null;
  try {
    return await getForYou(after);
  } catch {
    return null;
  }
}
