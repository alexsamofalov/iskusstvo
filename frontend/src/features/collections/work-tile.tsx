import Link from "next/link";
import type { ReactNode } from "react";
import { Picture } from "@/components/picture";
import type { WorkTileFragment } from "@/gql/graphql";
import { PlayButton } from "@/features/player/play-button";
import type { PlayerTrack } from "@/features/player/player";
import { playerTrack } from "@/features/salon/tracks";
import { readableBook } from "@/lib/books";
import { byline, formatDuration, formatYears, lifeYears } from "@/lib/format";
import { poemOpening, poemText } from "@/lib/text";

export type WorkTileItem = WorkTileFragment;

/** Where a work's own page is. */
export function workPath(item: WorkTileItem): string {
  switch (item.__typename) {
    case "Painting":
      return `/paintings/${item.slug}`;
    case "MusicTrack":
      return "/music";
    case "Poem":
      return `/poems/${item.slug}`;
    case "Novel": {
      const book = readableBook(item);
      return book ? `/read/${book}` : "/library";
    }
    case "Artist":
      return `/artists/${item.slug}`;
  }
}

/** What a work is called, for labels. */
export function workTitle(item: WorkTileItem): string {
  return item.__typename === "Painting" || item.__typename === "Artist" ? item.name : item.title;
}

const CARD = "flex aspect-[4/5] w-full flex-col rounded p-6";
const KICKER = "text-xs font-semibold tracking-[0.08em] uppercase";

/**
 * A work in a grid, as the gallery design draws it: a painting's picture with its caption, music
 * as a dark card that plays, a poem's opening lines, a novel's cover, an artist's portrait.
 * `queue` is the grid's music, for "next" in the player; `footer` goes under the caption.
 */
export function WorkTile({
  item,
  queue,
  footer,
}: {
  item: WorkTileItem;
  queue?: PlayerTrack[];
  footer?: ReactNode;
}) {
  return (
    <article className="flex flex-col gap-3">
      <TileBody item={item} queue={queue} />
      {footer}
    </article>
  );
}

function Caption({ title, sub, href }: { title: string; sub?: string; href: string }) {
  return (
    <div>
      <h3 className="font-display text-[21px] leading-tight font-medium">
        <Link href={href} className="hover:underline">
          {title}
        </Link>
      </h3>
      {sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}
    </div>
  );
}

function TileBody({ item, queue }: { item: WorkTileItem; queue?: PlayerTrack[] }) {
  const href = workPath(item);
  switch (item.__typename) {
    case "Painting":
      return (
        <>
          <Link href={href} aria-label={item.name} className="block overflow-hidden rounded">
            <Picture image={item.image} alt={item.name} fit="cover" className="aspect-[4/5]" />
          </Link>
          <Caption
            title={item.name}
            sub={byline(item.artists[0]?.name, formatYears(item.year))}
            href={href}
          />
        </>
      );
    case "MusicTrack": {
      const track = playerTrack(item);
      const composer = item.artists[0]?.name;
      return (
        <div className={`${CARD} bg-ink text-surface`}>
          <p className={`${KICKER} text-surface/70`}>
            {byline("Music", formatDuration(item.audio?.durationMs))}
          </p>
          <div className="my-auto">
            <h3 className="font-display text-[28px] leading-tight font-medium">{item.title}</h3>
            {composer && <p className="mt-1.5 text-sm text-surface/75">{composer}</p>}
          </div>
          {track && (
            <PlayButton
              track={track}
              queue={queue}
              className="flex size-[52px] items-center justify-center rounded-full bg-surface text-ink"
            />
          )}
        </div>
      );
    }
    case "Poem": {
      const lines = poemOpening(poemText(item.texts), 3);
      return (
        <Link href={href} className={`${CARD} border border-line bg-surface hover:border-ink`}>
          <p className={`${KICKER} text-muted`}>Poem</p>
          <div className="my-auto font-display text-[23px] leading-snug italic">
            {lines.length ? (
              lines.map((line, i) => <p key={i}>{line}</p>)
            ) : (
              <p className="not-italic">{item.title}</p>
            )}
          </div>
          <p className="text-sm text-muted">{byline(item.artists[0]?.name, lines.length ? item.title : undefined)}</p>
        </Link>
      );
    }
    case "Novel":
      return (
        <>
          <Link
            href={href}
            className={`${CARD} items-start justify-end bg-chip shadow-book hover:opacity-90`}
          >
            <p className={`${KICKER} text-muted`}>Novel</p>
            <p className="mt-2 font-display text-[28px] leading-tight font-medium">{item.title}</p>
          </Link>
          <Caption
            title={item.title}
            sub={byline(item.artists[0]?.name, formatYears(item.year))}
            href={href}
          />
        </>
      );
    case "Artist":
      return (
        <>
          <Link href={href} aria-label={item.name} className="block overflow-hidden rounded">
            <Picture
              image={item.images[0]}
              alt={item.name}
              fit="cover"
              className="aspect-[4/5]"
              label="Artist"
            />
          </Link>
          <Caption title={item.name} sub={lifeYears(item.birthYear, item.deathYear)} href={href} />
        </>
      );
  }
}

/** The music of a grid, in order: what "next" steps through. */
export function tileQueue(items: WorkTileItem[]): PlayerTrack[] {
  return items.flatMap((item) => {
    const track = item.__typename === "MusicTrack" ? playerTrack(item) : undefined;
    return track ? [track] : [];
  });
}
