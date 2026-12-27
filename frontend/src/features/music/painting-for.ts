"use server";

import { getPaintingFor } from "./music.data";

/** For the browser: the painting to show while a track plays, fetched on the server. */
export async function paintingFor(track: string) {
  if (!/^[a-z0-9-]{1,200}$/.test(track)) return null;
  return getPaintingFor(track);
}
