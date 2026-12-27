"use client";

import { formatDuration } from "@/lib/format";
import { usePlayer } from "./player";

/** "1:54 / 4:33" for the track, the first half moving while it plays. */
export function PlayTime({ slug, durationMs }: { slug: string; durationMs?: number | null }) {
  const player = usePlayer();
  const current = player.track?.slug === slug;
  const total = current && player.duration ? player.duration * 1000 : durationMs;
  return (
    <span className="flex-none text-sm tabular-nums">
      {formatDuration(current ? player.time * 1000 : 0)} / {formatDuration(total) ?? "–:––"}
    </span>
  );
}
