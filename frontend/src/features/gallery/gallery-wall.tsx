"use client";

import Link from "next/link";
import { useCallback } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import { Masonry } from "@/components/masonry";
import { Picture } from "@/components/picture";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";
import { moreGallery } from "./gallery.actions";
import { href, type Choice } from "./links";

const slugOf = (p: SalonPaintingFragment) => p.slug;
/** A picture's height in a column one unit wide (4:5 when unknown), and its two-line caption. */
export const paintingHeight = (p: SalonPaintingFragment) => 1 / (p.image?.ratio || 0.8) + 0.25;

/** A painting in a masonry column: the picture, its name, painter and years. */
export function PaintingTile({ painting: p }: { painting: SalonPaintingFragment }) {
  return (
    <li>
      <Link href={`/paintings/${p.slug}`} className="group block">
        <Picture
          image={p.image}
          alt={p.name}
          className="rounded-sm transition-shadow group-hover:shadow-frame"
        />
        <span className="mt-3 block">
          <span className="block font-display text-xl leading-tight font-semibold">{p.name}</span>
          <span className="mt-0.5 block text-[13px] text-muted">
            {byline(p.artists[0]?.name, formatYears(p.year))}
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * The paintings in even masonry columns, and more as the reader scrolls: each new one goes to
 * the bottom of the shortest column, and nothing shown moves.
 */
export function GalleryWall({
  choice,
  first,
  next,
}: {
  choice: Choice;
  first: SalonPaintingFragment[];
  next: number | null;
}) {
  const { mood, style, country, century, artist, q } = choice;
  const load = useCallback(
    (page: number) => moreGallery({ mood, style, country, century, artist, q }, page),
    [mood, style, country, century, artist, q],
  );
  const wall = useInfinite({ first, next, load, key: slugOf });
  return (
    <div>
      <Masonry
        label="Paintings"
        items={wall.items}
        height={paintingHeight}
        itemKey={slugOf}
        render={(p) => <PaintingTile painting={p} />}
      />
      <InfiniteEnd
        end={wall.end}
        state={wall.state}
        more={() => void wall.more()}
        done={wall.next === null}
        doneText="That’s every painting here."
        nextHref={wall.next === null ? undefined : href(choice, { page: wall.next })}
      />
    </div>
  );
}
