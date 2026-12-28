"use client";

import Link from "next/link";
import { useCallback } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import type { SalonPoemFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";
import { poemOpening, poemText } from "@/lib/text";
import { shelfHref, type ShelfFilter } from "./links";
import { morePoems } from "./shelf.actions";

const slugOf = (p: { slug: string }) => p.slug;

/** The poems of a choice, each with its first line, and more as the reader scrolls. */
export function PoemWall({
  filter,
  first,
  next,
}: {
  filter: ShelfFilter;
  first: SalonPoemFragment[];
  next: number | null;
}) {
  const { mood, country, century } = filter;
  const load = useCallback(
    (page: number) => morePoems({ mood, country, century }, page),
    [mood, country, century],
  );
  const wall = useInfinite({ first, next, load, key: slugOf });
  return (
    <>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-x-8">
        {wall.items.map((poem) => (
          <li key={poem.slug} className="border-b border-line">
            <Link href={`/poems/${poem.slug}`} className="flex flex-col gap-1 py-4">
              <span className="font-display text-[22px] leading-tight font-semibold">{poem.title}</span>
              <span className="truncate font-display text-[17px] text-ink-soft italic">
                {poemOpening(poemText(poem.texts), 1)[0]}
              </span>
              <span className="text-[13px] text-muted">
                {byline(poem.artists[0]?.name, formatYears(poem.year))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <InfiniteEnd
        end={wall.end}
        state={wall.state}
        more={() => void wall.more()}
        done={wall.next === null}
        doneText="That’s every poem here."
        nextHref={wall.next === null ? undefined : shelfHref("/poems", filter, {}, wall.next)}
      />
    </>
  );
}
