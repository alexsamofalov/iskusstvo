import Link from "next/link";
import { Picture } from "@/components/picture";
import { SectionHeader } from "@/components/section-header";
import type { SalonQuery } from "@/gql/graphql";
import { SaveToCollectionButton } from "@/features/collections/collections-dialog";
import { PlayButton } from "@/features/player/play-button";
import { byline, formatDuration, formatYears } from "@/lib/format";
import { poemOpening, poemText } from "@/lib/text";
import { playerTrack } from "./tracks";

type Set = SalonQuery["salon"]["set"];

const KICKER = "text-xs tracking-[0.1em] text-subtle uppercase";
const TITLE = "font-display text-[22px] font-semibold";
const BYLINE = "text-[13px] text-muted";

export function SetCard({ number, set, mood }: { number: number; set: Set; mood: string }) {
  const { painting, track, poem } = set;
  const music = playerTrack(track);
  if (!painting && !music && !poem) return null;
  return (
    <article aria-label={`A ${mood} set`} className="flex flex-col gap-5">
      <SectionHeader number={number} label="A set · painting, music, poem" note="pagesiq curators" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-[clamp(32px,4vw,44px)] font-medium">For a {mood.toLowerCase()} evening</h2>
        <div className="flex gap-2.5">
          {music && (
            <PlayButton
              track={music}
              icon={false}
              className="h-11 rounded-full bg-ink px-5 text-sm font-medium text-surface"
            >
              Play the set
            </PlayButton>
          )}
          <SaveToCollectionButton
            works={[
              ...(painting ? [{ kind: "PAINTING" as const, id: painting.id }] : []),
              ...(track ? [{ kind: "TRACK" as const, id: track.id }] : []),
              ...(poem ? [{ kind: "POEM" as const, id: poem.id }] : []),
            ]}
            noun="set"
            className="h-11 rounded-full border border-line-strong bg-surface px-5 text-sm font-medium"
          >
            Save the set
          </SaveToCollectionButton>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-5">
        {painting && (
          <Link href={`/paintings/${painting.slug}`} className="flex flex-col gap-3">
            <Picture image={painting.image} alt={painting.name} fit="cover" className="aspect-square rounded" />
            <div>
              <div className={KICKER}>Look</div>
              <div className={TITLE}>{painting.name}</div>
              <div className={BYLINE}>
                {byline(painting.artists[0]?.name, formatYears(painting.year))}
              </div>
            </div>
          </Link>
        )}
        {track && music && (
          <div className="flex flex-col gap-3">
            <div className="flex aspect-square flex-col justify-between rounded bg-ink p-7 text-surface">
              <span className="font-display text-[34px] leading-[1.1]">{track.title}</span>
              <PlayButton
                track={music}
                iconSize={18}
                className="flex size-14 items-center justify-center rounded-full bg-surface text-ink"
              />
            </div>
            <div>
              <div className={KICKER}>Listen</div>
              <div className={TITLE}>{track.title}</div>
              <div className={BYLINE}>
                {byline(music.artist, formatDuration(music.durationMs))}
              </div>
            </div>
          </div>
        )}
        {poem && (
          <Link href={`/poems/${poem.slug}`} className="flex flex-col gap-3">
            <div className="flex aspect-square items-center rounded border border-line bg-surface p-8">
              <p className="font-display text-[26px] leading-[1.4] italic">
                {poemOpening(poemText(poem.texts), 2).map((line, i) => (
                  <span key={i} className="block">
                    {line}
                  </span>
                ))}
              </p>
            </div>
            <div>
              <div className={KICKER}>Read</div>
              <div className={TITLE}>{poem.title}</div>
              <div className={BYLINE}>{byline(poem.artists[0]?.name, formatYears(poem.year))}</div>
            </div>
          </Link>
        )}
      </div>
    </article>
  );
}
