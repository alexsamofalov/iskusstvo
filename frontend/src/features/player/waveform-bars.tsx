"use client";

import { usePlayer } from "./player";
import { waveform } from "./waveform";

/** The waveform, lit up to where the track has played; a click seeks. */
export function WaveformBars({ slug, durationMs }: { slug: string; durationMs?: number | null }) {
  const player = usePlayer();
  const current = player.track?.slug === slug;
  const duration = current && player.duration ? player.duration : (durationMs ?? 0) / 1000;
  const done = current && duration ? player.time / duration : 0;
  const bars = waveform(slug);
  return (
    <div
      className="flex h-14 flex-1 items-center gap-[3px]"
      onClick={(e) => {
        if (!current || !duration) return;
        const box = e.currentTarget.getBoundingClientRect();
        player.seek(((e.clientX - box.left) / box.width) * duration);
      }}
      aria-hidden="true"
    >
      {bars.map((height, i) => (
        <span
          key={i}
          className="flex-1 rounded-[2px]"
          style={{
            height: `${height}%`,
            background: i / bars.length < done ? "var(--surface)" : "var(--muted)",
          }}
        />
      ))}
    </div>
  );
}
