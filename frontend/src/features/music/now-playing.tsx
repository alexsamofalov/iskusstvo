"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from "@/components/icons";
import { Picture } from "@/components/picture";
import { LikeButton } from "@/components/work-state";
import { SaveToCollectionButton } from "@/features/collections/collections-dialog";
import { usePlayer, type PlayerTrack } from "@/features/player/player";
import { formatDuration } from "@/lib/format";
import { paintingFor } from "./painting-for";

type Painting = Awaited<ReturnType<typeof paintingFor>>;

/**
 * What plays, with a painting in its mood to look at. Before anything plays it offers the
 * first piece of the list.
 */
export function NowPlaying({ first, queue }: { first: PlayerTrack | undefined; queue: PlayerTrack[] }) {
  const player = usePlayer();
  const track = player.track ?? first;
  const [painting, setPainting] = useState<{ track: string; painting: Painting } | null>(null);

  useEffect(() => {
    if (!track) return;
    let live = true;
    paintingFor(track.slug).then(
      (p) => live && setPainting({ track: track.slug, painting: p }),
      () => live && setPainting({ track: track.slug, painting: null }),
    );
    return () => {
      live = false;
    };
  }, [track]);

  if (!track) return null;
  const current = player.track?.slug === track.slug;
  const shown = painting?.track === track.slug ? painting.painting : null;
  const duration = current && player.duration ? player.duration : (track.durationMs ?? 0) / 1000;
  const time = current ? player.time : 0;
  const at = queue.findIndex((t) => t.slug === track.slug);

  return (
    <aside
      aria-label="Now playing"
      className="flex flex-col gap-5 rounded-md border border-line bg-surface p-7 lg:sticky lg:top-8"
    >
      <h2 className="text-xs font-medium tracking-[0.1em] text-subtle uppercase">
        {current ? "Now playing" : "Ready to play"}
      </h2>
      <Picture
        image={shown?.image}
        alt={shown?.name ?? ""}
        fit="cover"
        className="aspect-[4/3] rounded"
        label="Paired painting"
      />
      <div>
        <p className="font-display text-[34px] leading-[1.1] font-medium">{track.title}</p>
        {track.artist && <p className="mt-1 text-sm text-muted">{track.artist}</p>}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted tabular-nums">
        <span>{formatDuration(time * 1000)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.round(duration))}
          value={Math.round(time)}
          disabled={!current}
          onChange={(e) => player.seek(Number(e.target.value))}
          aria-label="Position"
          className="h-1 flex-1 accent-ink"
        />
        <span>{formatDuration(duration * 1000) ?? "–:––"}</span>
      </div>
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          aria-label="Previous"
          disabled={!current || at <= 0}
          onClick={() => player.step(-1)}
          className="flex size-11 items-center justify-center rounded-full disabled:opacity-30"
        >
          <PrevIcon />
        </button>
        <button
          type="button"
          aria-label={current && player.playing ? "Pause" : "Play"}
          onClick={() => player.toggle(track, queue)}
          className="flex size-[60px] items-center justify-center rounded-full bg-ink text-surface"
        >
          {current && player.playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          type="button"
          aria-label="Next"
          disabled={!current || at === -1 || at >= queue.length - 1}
          onClick={() => player.step(1)}
          className="flex size-11 items-center justify-center rounded-full disabled:opacity-30"
        >
          <NextIcon />
        </button>
      </div>
      <div className="flex gap-2.5">
        <LikeButton
          work={{ kind: "TRACK", id: track.id }}
          noun="piece"
          iconSize={16}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line-strong text-sm font-medium aria-pressed:text-accent"
        />
        <SaveToCollectionButton
          works={[{ kind: "TRACK", id: track.id }]}
          noun="piece"
          className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong text-sm font-medium"
        >
          Add to gallery
        </SaveToCollectionButton>
        <SaveToCollectionButton
          type="PLAYLIST"
          works={[{ kind: "TRACK", id: track.id }]}
          noun="piece"
          className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong text-sm font-medium"
        >
          Add to playlist
        </SaveToCollectionButton>
      </div>
      {shown && (
        <p className="text-sm text-muted">
          Looking at{" "}
          <Link href={`/paintings/${shown.slug}`} className="text-accent">
            {shown.name}
          </Link>
          {shown.artists[0] && ` by ${shown.artists[0].name}`} while you listen
        </p>
      )}
    </aside>
  );
}
