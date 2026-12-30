"use client";

import { SectionHeader } from "@/components/section-header";
import { ArtistLink } from "@/components/artist-link";
import { PlusIcon } from "@/components/icons";
import { WORK_ACTION, WorkActions } from "@/components/work-actions";
import type { SalonTrackFragment } from "@/gql/graphql";
import { SaveToCollectionButton } from "@/features/collections/collections-dialog";
import { PlayButton } from "@/features/player/play-button";
import { PlayTime } from "@/features/player/play-time";
import { usePlayer } from "@/features/player/player";
import { WaveformBars } from "@/features/player/waveform-bars";
import { byline, formatYears } from "@/lib/format";
import { excerpt, surname } from "@/lib/text";
import { playerTrack } from "./tracks";
import { Vinyl } from "./vinyl";

export function MusicCard({ number, track }: { number: number; track: SalonTrackFragment }) {
  const player = usePlayer();
  const music = playerTrack(track);
  const composer = track.artists[0]?.name;
  const kinds = [...track.genres, ...track.styles].map((t) => t.name).slice(0, 2);
  return (
    <article aria-label="Music" className="flex flex-col gap-5">
      <SectionHeader number={number} label="Music" note="pagesiq curators" />
      {/* The card is always dark: it swaps the page's ink and surface. */}
      <div className="flex flex-wrap items-center gap-12 rounded-md bg-ink p-6 text-surface sm:p-12">
        <Vinyl
          label={surname(composer)}
          sublabel={formatYears(track.year)}
          spinning={player.track?.slug === track.slug && player.playing}
        />
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-[22px]">
          <div>
            {kinds.length > 0 && (
              <div className="text-xs font-medium tracking-[0.12em] text-stone uppercase [[data-theme=night]_&]:text-ink-soft">
                {kinds.join(" · ")}
              </div>
            )}
            <h2 className="mt-2.5 font-display text-[clamp(34px,4vw,48px)] leading-[1.05] font-medium">{track.title}</h2>
            {composer && (
              <p className="mt-2 text-base opacity-75">
                <ArtistLink artist={track.artists[0]} />
              </p>
            )}
          </div>
          {music && (
            <div className="flex items-center gap-[18px]">
              <PlayButton
                track={music}
                className="flex size-16 flex-none items-center justify-center rounded-full bg-surface text-ink"
              />
              <WaveformBars slug={track.slug} durationMs={track.audio?.durationMs} />
              <span className="opacity-75">
                <PlayTime slug={track.slug} durationMs={track.audio?.durationMs} />
              </span>
            </div>
          )}
          {track.description && (
            <p className="font-display text-[21px] leading-[1.45] italic opacity-85">
              {excerpt(track.description, 2)}
            </p>
          )}
          <WorkActions
            title={byline(track.title, composer)}
            path="/music"
            noun="piece"
            work={{ kind: "TRACK", id: track.id }}
            className="border-t border-ink-soft pt-3"
          >
            <SaveToCollectionButton
              type="PLAYLIST"
              works={[{ kind: "TRACK", id: track.id }]}
              noun="piece"
              className={WORK_ACTION}
            >
              <PlusIcon size={16} />
              Add to playlist
            </SaveToCollectionButton>
          </WorkActions>
        </div>
      </div>
    </article>
  );
}
