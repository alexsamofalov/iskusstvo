"use client";

import type { ReactNode } from "react";
import { usePlayer, type PlayerTrack } from "@/features/player/player";
import { PlayButton } from "@/features/player/play-button";
import { byline, formatDuration } from "@/lib/format";

export interface ListedTrack extends PlayerTrack {
  /** "Classical · 1846": what kind of piece, and when. */
  about?: string;
}

/**
 * The pieces, each with its play button; the one playing is shaded. `actions` go at the end of
 * each row, in the same order (a playlist owner's move and remove).
 */
export function TrackList({ tracks, actions }: { tracks: ListedTrack[]; actions?: ReactNode[] }) {
  const player = usePlayer();
  return (
    <ol className="overflow-hidden rounded-md border border-line bg-surface">
      {tracks.map((track, i) => {
        const current = player.track?.slug === track.slug;
        return (
          <li
            key={track.slug}
            className={`flex items-center gap-3.5 border-b border-line px-4 py-2.5 last:border-b-0 ${current ? "bg-chip" : ""}`}
          >
            <PlayButton
              track={track}
              queue={tracks}
              iconSize={12}
              className={`flex size-11 flex-none items-center justify-center rounded-full border ${current && player.playing ? "border-ink bg-ink text-surface" : "border-line-strong"}`}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-medium">{track.title}</div>
              <div className="truncate text-[13px] text-subtle">
                {byline(track.artist, track.about)}
              </div>
            </div>
            <span className="flex-none text-sm text-muted tabular-nums">
              {formatDuration(track.durationMs)}
            </span>
            {actions?.[i]}
          </li>
        );
      })}
    </ol>
  );
}
