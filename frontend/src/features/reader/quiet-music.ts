"use server";

import { getListening } from "@/features/music/music.data";
import { playerTrack } from "@/features/salon/tracks";
import type { PlayerTrack } from "@/features/player/player";
import { QUIET_MOODS } from "./settings";


/** Music in a mood to read by, as the player wants it. */
export async function quietMusic(mood: string): Promise<PlayerTrack[]> {
  if (!(QUIET_MOODS as readonly string[]).includes(mood)) return [];
  const room = await getListening(mood, undefined);
  return room.tracks.map(playerTrack).filter((t): t is PlayerTrack => t !== undefined);
}
