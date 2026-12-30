import type { SalonTrackFragment } from "@/gql/graphql";
import type { PlayerTrack } from "@/features/player/player";

/** A catalog track as the player wants it; undefined when it has no audio to play. */
export function playerTrack(track: SalonTrackFragment | null | undefined): PlayerTrack | undefined {
  if (!track?.audio?.url) return undefined;
  return {
    id: track.id,
    slug: track.slug,
    title: track.title,
    artist: track.artists.map((a) => a.name).join(", ") || undefined,
    url: track.audio.url,
    durationMs: track.audio.durationMs,
  };
}
