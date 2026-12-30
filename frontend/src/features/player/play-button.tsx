"use client";

import type { ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@/components/icons";
import { usePlayer, type PlayerTrack } from "./player";

/** Plays or pauses a track. Children replace the icon's label (a pill with the title, say). */
export function PlayButton({
  track,
  queue,
  className,
  iconSize = 20,
  icon = true,
  iconClassName,
  children,
}: {
  track: PlayerTrack;
  queue?: PlayerTrack[];
  className?: string;
  iconSize?: number;
  /** False for a text-only button. */
  icon?: boolean;
  /** Wraps the icon, e.g. a round black badge inside a pill. */
  iconClassName?: string;
  children?: ReactNode;
}) {
  const player = usePlayer();
  const on = player.track?.slug === track.slug && player.playing;
  const glyph = icon && (on ? <PauseIcon size={iconSize} /> : <PlayIcon size={iconSize} />);
  return (
    <button
      type="button"
      onClick={() => player.toggle(track, queue)}
      aria-label={`${on ? "Pause" : "Play"} ${track.title}`}
      aria-pressed={on}
      className={className}
    >
      {glyph && iconClassName ? <span className={iconClassName}>{glyph}</span> : glyph}
      {children}
    </button>
  );
}
