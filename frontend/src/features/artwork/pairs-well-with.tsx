import Link from "next/link";
import { BookIcon } from "@/components/icons";
import { PlayButton } from "@/features/player/play-button";
import { playerTrack } from "@/features/salon/tracks";
import { byline, formatDuration } from "@/lib/format";
import { getPairing } from "./artwork.data";

/** Music and a poem that share a mood with the painting. */
export async function PairsWellWith({ painting }: { painting: string }) {
  const pairing = await getPairing(painting);
  const music = playerTrack(pairing?.track);
  const poem = pairing?.poem;
  if (!music && !poem) return null;
  return (
    <section
      aria-label="Pairs well with"
      className="flex flex-col gap-3 rounded-md border border-line bg-surface px-4 pt-[18px] pb-4"
    >
      <h2 className="text-xs tracking-[0.1em] text-subtle uppercase">
        Pairs well with{pairing?.mood && ` · ${pairing.mood.name.toLowerCase()}`}
      </h2>
      {music && (
        <div className="flex items-center gap-3">
          <PlayButton
            track={music}
            iconSize={14}
            className="flex size-11 flex-none items-center justify-center rounded-full bg-ink text-surface"
          />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium">{music.title}</div>
            <div className="text-[13px] text-subtle">
              {byline(music.artist, formatDuration(music.durationMs))}
            </div>
          </div>
        </div>
      )}
      {poem && (
        <Link href={`/poems/${poem.slug}`} className="flex items-center gap-3">
          <span className="flex size-11 flex-none items-center justify-center rounded-full bg-chip">
            <BookIcon />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-medium">{poem.title}</span>
            <span className="block text-[13px] text-subtle">
              {byline(poem.artists[0]?.name, "Poem")}
            </span>
          </span>
        </Link>
      )}
    </section>
  );
}
